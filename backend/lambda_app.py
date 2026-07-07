"""
Lambda adapter — stateless variant of the API for AWS Lambda + Function URL.

main.py keeps jobs in process memory and analyzes in a background task;
neither survives Lambda's per-invocation lifecycle. Here /api/upload
processes the file synchronously (heuristic demo mode completes in
milliseconds; LLM mode fits comfortably in the function timeout) and
persists the full result to S3, so any later invocation can serve
status/analytics/complaints for the job.

Env:
  RESULTS_BUCKET — S3 bucket for job results (required)
"""

import asyncio
import json
import os
import traceback
import uuid
from datetime import datetime
from typing import Optional

import boto3
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from services.parser import parse_upload, compute_analytics
from services import linkedin_service as li
from main import _fallback_analysis, llm_client

BUCKET = os.environ["RESULTS_BUCKET"]
BATCH_SIZE = 15
LINKEDIN_JOB_ID = "linkedin-live"  # stable job the dashboard reads social complaints from

s3 = boto3.client("s3")

app = FastAPI(title="RAKBANK Complaint Analyzer", version="1.0.0-lambda")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _key(job_id: str) -> str:
    return f"jobs/{job_id}.json"


def _load(job_id: str) -> dict:
    try:
        obj = s3.get_object(Bucket=BUCKET, Key=_key(job_id))
    except s3.exceptions.NoSuchKey:
        raise HTTPException(404, "Job not found")
    return json.loads(obj["Body"].read())


@app.get("/api/health")
async def health():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat(), "mode": "lambda"}


@app.post("/api/upload")
async def upload_file(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(400, "No filename provided")
    ext = file.filename.rsplit(".", 1)[-1].lower()
    if ext not in ("csv", "xlsx", "xls"):
        raise HTTPException(400, f"Unsupported file type: .{ext}. Use .csv or .xlsx")

    contents = await file.read()
    try:
        raw_complaints = parse_upload(contents, file.filename)
    except ValueError as e:
        raise HTTPException(400, str(e))

    # Synchronous analysis — LLM when configured, heuristic fallback otherwise.
    processed = []
    batches = [raw_complaints[i:i + BATCH_SIZE] for i in range(0, len(raw_complaints), BATCH_SIZE)]
    for batch in batches:
        try:
            analyses = await llm_client.analyze_complaints(batch)
        except Exception:
            # Surface the reason in CloudWatch — a silent fallback here once
            # masked a retired-model 404 for days.
            traceback.print_exc()
            analyses = [_fallback_analysis(c) for c in batch]
        processed.extend({**c, "analysis": a} for c, a in zip(batch, analyses))

    job_id = str(uuid.uuid4())[:8]
    s3.put_object(
        Bucket=BUCKET,
        Key=_key(job_id),
        Body=json.dumps({
            "processed": processed,
            "analytics": compute_analytics(processed),
            "uploaded_at": datetime.utcnow().isoformat(),
            "filename": file.filename,
        }, default=str),
        ContentType="application/json",
    )

    return {"job_id": job_id, "total_complaints": len(raw_complaints), "status": "processing"}


@app.get("/api/status/{job_id}")
async def get_status(job_id: str):
    data = _load(job_id)
    total = len(data["processed"])
    return {
        "job_id": job_id, "status": "complete", "progress": 100,
        "total": total, "processed": total, "message": "Dashboard ready.",
    }


@app.get("/api/analytics/{job_id}")
async def get_analytics(job_id: str):
    data = _load(job_id)
    return {
        "analytics": data["analytics"],
        "filename": data["filename"],
        "uploaded_at": data["uploaded_at"],
    }


@app.get("/api/complaints/{job_id}")
async def get_complaints(job_id: str, category: Optional[str] = None, min_sentiment: Optional[int] = None):
    processed = _load(job_id)["processed"]
    if category:
        processed = [c for c in processed if c.get("analysis", {}).get("primary_category") == category]
    if min_sentiment:
        processed = [c for c in processed if c.get("analysis", {}).get("sentiment_score", 0) >= min_sentiment]
    return {"complaints": processed, "total": len(processed)}


# ── LinkedIn social listening ───────────────────────────────────────
def _load_optional(job_id: str) -> dict:
    try:
        obj = s3.get_object(Bucket=BUCKET, Key=_key(job_id))
        return json.loads(obj["Body"].read())
    except s3.exceptions.NoSuchKey:
        return {"processed": [], "analytics": None, "cursor": None}


def _persist_linkedin(result: dict) -> dict:
    existing = _load_optional(LINKEDIN_JOB_ID)
    merged = li.merge_complaints(existing.get("processed", []), result["complaints"])
    payload = {
        "processed": merged,
        "analytics": compute_analytics(merged),
        "uploaded_at": datetime.utcnow().isoformat(),
        "filename": "LinkedIn Live",
        "cursor": result.get("cursor"),
    }
    s3.put_object(
        Bucket=BUCKET, Key=_key(LINKEDIN_JOB_ID),
        Body=json.dumps(payload, default=str), ContentType="application/json",
    )
    return {
        "job_id": LINKEDIN_JOB_ID,
        "fetched": result["fetched"],
        "new_complaints": len(result["complaints"]),
        "total_complaints": len(merged),
        "classified_by": result["classified_by"],
    }


async def _run_linkedin_sync() -> dict:
    since = _load_optional(LINKEDIN_JOB_ID).get("cursor")
    result = await li.sync_linkedin(llm_client, since=since)
    return _persist_linkedin(result)


@app.post("/api/jobs/sync-linkedin")
async def sync_linkedin_endpoint():
    try:
        return await _run_linkedin_sync()
    except li.LinkedInConfigError as e:
        raise HTTPException(503, str(e))
    except li.LinkedInTokenExpiredError:
        # Fallback 2: alert + halt (do not crash the server).
        print("ALERT: LinkedIn Token Expired - Manual Refresh Required")
        raise HTTPException(401, "LinkedIn Token Expired - Manual Refresh Required")
    except li.LinkedInRateLimitError as e:
        # Fallback 1: rate limited beyond budget — pause gracefully.
        raise HTTPException(429, str(e))
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(502, f"LinkedIn sync failed: {e}")


_asgi = Mangum(app)


def handler(event, context):
    """Dual entry point: EventBridge cron → sync; otherwise HTTP via Mangum."""
    if event.get("source") == "aws.events" or event.get("detail-type") == "Scheduled Event":
        try:
            summary = asyncio.run(_run_linkedin_sync())
            print(f"Scheduled LinkedIn sync: {summary}")
            return {"ok": True, **summary}
        except li.LinkedInTokenExpiredError:
            print("ALERT: LinkedIn Token Expired - Manual Refresh Required")
            return {"ok": False, "error": "token_expired"}
        except li.LinkedInError as e:
            print(f"Scheduled LinkedIn sync error: {e}")
            return {"ok": False, "error": str(e)}
    return _asgi(event, context)
