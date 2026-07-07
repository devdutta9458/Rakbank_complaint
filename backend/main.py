"""
RAKBANK Complaint Analyzer — FastAPI Backend
"""

import os
import asyncio
import uuid
from datetime import datetime
from typing import Optional

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from services.parser import parse_upload, compute_analytics
from services.llm import LLMClient
from services import linkedin_service as li

app = FastAPI(title="RAKBANK Complaint Analyzer", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory store (swap for DB in production)
complaint_store: dict[str, dict] = {}
llm_client = LLMClient()

BATCH_SIZE = 15


class ProcessingStatus(BaseModel):
    job_id: str
    status: str  # ingesting | anonymizing | analyzing | complete | error
    progress: float  # 0-100
    total: int
    processed: int
    message: str


# Active jobs tracker
jobs: dict[str, ProcessingStatus] = {}


@app.get("/api/health")
async def health():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}


@app.post("/api/upload")
async def upload_file(file: UploadFile = File(...)):
    """Upload a CSV/XLSX complaint dump and trigger async processing."""
    if not file.filename:
        raise HTTPException(400, "No filename provided")

    ext = file.filename.rsplit(".", 1)[-1].lower()
    if ext not in ("csv", "xlsx", "xls"):
        raise HTTPException(400, f"Unsupported file type: .{ext}. Use .csv or .xlsx")

    contents = await file.read()
    job_id = str(uuid.uuid4())[:8]

    # Parse file
    try:
        jobs[job_id] = ProcessingStatus(
            job_id=job_id, status="ingesting", progress=5,
            total=0, processed=0, message="Parsing uploaded file..."
        )
        raw_complaints = parse_upload(contents, file.filename)
    except ValueError as e:
        raise HTTPException(400, str(e))

    jobs[job_id].total = len(raw_complaints)
    jobs[job_id].progress = 15
    jobs[job_id].status = "anonymizing"
    jobs[job_id].message = f"Ingested {len(raw_complaints)} complaints. Anonymizing PII..."

    # Store raw + kick off async LLM processing
    complaint_store[job_id] = {
        "raw": raw_complaints,
        "processed": [],
        "analytics": None,
        "uploaded_at": datetime.utcnow().isoformat(),
        "filename": file.filename,
    }

    asyncio.create_task(_process_job(job_id, raw_complaints))

    return {"job_id": job_id, "total_complaints": len(raw_complaints), "status": "processing"}


async def _process_job(job_id: str, raw_complaints: list[dict]):
    """Process complaints through LLM in batches."""
    try:
        jobs[job_id].status = "analyzing"
        jobs[job_id].progress = 25
        jobs[job_id].message = "Running AI semantic analysis..."

        processed = []
        batches = [raw_complaints[i:i + BATCH_SIZE] for i in range(0, len(raw_complaints), BATCH_SIZE)]

        for batch_idx, batch in enumerate(batches):
            try:
                analyses = await llm_client.analyze_complaints(batch)
            except Exception as e:
                # Fallback: generate placeholder analysis if LLM unavailable
                analyses = [_fallback_analysis(c) for c in batch]

            for complaint, analysis in zip(batch, analyses):
                entry = {**complaint, "analysis": analysis}
                processed.append(entry)

            done = len(processed)
            pct = 25 + (done / len(raw_complaints)) * 65
            jobs[job_id].progress = round(pct, 1)
            jobs[job_id].processed = done
            jobs[job_id].message = f"Analyzed {done}/{len(raw_complaints)} complaints..."

        complaint_store[job_id]["processed"] = processed
        complaint_store[job_id]["analytics"] = compute_analytics(processed)

        jobs[job_id].status = "complete"
        jobs[job_id].progress = 100
        jobs[job_id].processed = len(raw_complaints)
        jobs[job_id].message = "Dashboard ready."

    except Exception as e:
        jobs[job_id].status = "error"
        jobs[job_id].message = f"Processing failed: {str(e)}"


def _fallback_analysis(complaint: dict) -> dict:
    """Generate deterministic fallback when LLM is unavailable (demo mode)."""
    import hashlib
    desc = (complaint.get("description") or "").lower()
    h = int(hashlib.md5(desc.encode()).hexdigest()[:8], 16)

    categories = [
        "Digital Onboarding", "ATM Disputes", "Balance Transfers",
        "Cards", "Account Services", "Remittances", "Loans/Mortgages"
    ]

    # Keyword-based heuristic
    if any(w in desc for w in ["atm", "cash", "dispense", "withdraw"]):
        cat = "ATM Disputes"
        sub = "Cash not dispensed but debited" if "not" in desc else "ATM card retention"
    elif any(w in desc for w in ["card", "block", "credit", "debit", "merchant"]):
        cat = "Cards"
        sub = "Card blocked after international transaction" if "international" in desc else "Unauthorized card charge"
    elif any(w in desc for w in ["onboarding", "registration", "eid", "uae pass", "signup", "login"]):
        cat = "Digital Onboarding"
        sub = "EID scanning timeout" if "eid" in desc else "UAE Pass integration failure"
    elif any(w in desc for w in ["transfer", "balance", "fund"]):
        cat = "Balance Transfers"
        sub = "Delayed inter-bank transfer"
    elif any(w in desc for w in ["remit", "exchange", "forex", "send money"]):
        cat = "Remittances"
        sub = "Exchange rate discrepancy"
    elif any(w in desc for w in ["loan", "mortgage", "emi", "interest"]):
        cat = "Loans/Mortgages"
        sub = "EMI debit date mismatch"
    else:
        cat = categories[h % len(categories)]
        sub = "General service inquiry"

    # Sentiment from aggressive keywords
    angry_words = ["worst", "terrible", "scam", "fraud", "unacceptable", "ridiculous", "furious", "closing my account", "legal"]
    mild_words = ["disappointed", "frustrated", "unhappy", "annoyed", "waiting"]
    sentiment = 3
    if any(w in desc for w in angry_words):
        sentiment = 5
    elif any(w in desc for w in mild_words):
        sentiment = 4
    elif any(w in desc for w in ["please", "kindly", "could you", "inquiry", "question"]):
        sentiment = 1

    # Entity extraction
    entities = {"atm_id": None, "error_code": None, "branch_name": None, "merchant": None, "amount": None}
    import re
    atm_match = re.search(r"#?ATM\d+", desc, re.IGNORECASE)
    if atm_match:
        entities["atm_id"] = atm_match.group().upper()
    err_match = re.search(r"(?:error|code)\s*#?\s*(\w+\d+)", desc, re.IGNORECASE)
    if err_match:
        entities["error_code"] = err_match.group(1).upper()
    amt_match = re.search(r"AED\s?[\d,]+\.?\d*", desc, re.IGNORECASE)
    if amt_match:
        entities["amount"] = amt_match.group()

    resolutions = {
        "ATM Disputes": "Initiate ATM journal pull for the terminal. Cross-check with switch logs and process provisional credit within 48h per CB UAE guidelines.",
        "Cards": "Verify transaction via Visa/MC network. If unauthorized, initiate chargeback. If travel-related, whitelist region and unblock.",
        "Digital Onboarding": "Escalate to Digital Channels team. Check ICA/EIDA gateway logs for the session. Offer branch walk-in as fallback.",
        "Balance Transfers": "Trace via UAEFTS/IPP reference. Confirm beneficiary bank receipt. Escalate to payments ops if >24h SLA breach.",
        "Remittances": "Verify FX rate lock timestamp. Compare with treasury mid-market rate. Process adjustment if spread >0.5% deviation.",
        "Loans/Mortgages": "Review loan schedule vs actual debit dates. Correct standing instruction if misaligned. Waive penalty if bank error.",
        "Account Services": "Review account status and recent transactions. Update records as needed. Confirm resolution with customer within 24h.",
    }

    return {
        "primary_category": cat,
        "sub_issue": sub,
        "sentiment_score": sentiment,
        "extracted_entities": entities,
        "actionable_resolution": resolutions.get(cat, "Route to relevant department for manual review."),
    }


@app.get("/api/status/{job_id}")
async def get_status(job_id: str):
    """Poll processing status."""
    if job_id not in jobs:
        raise HTTPException(404, "Job not found")
    return jobs[job_id].model_dump()


@app.get("/api/analytics/{job_id}")
async def get_analytics(job_id: str):
    """Return computed analytics for a completed job."""
    if job_id not in complaint_store:
        raise HTTPException(404, "Job not found")
    data = complaint_store[job_id]
    if data["analytics"] is None:
        return JSONResponse({"status": "still_processing"}, status_code=202)
    return {
        "analytics": data["analytics"],
        "filename": data["filename"],
        "uploaded_at": data["uploaded_at"],
    }


@app.get("/api/complaints/{job_id}")
async def get_complaints(job_id: str, category: Optional[str] = None, min_sentiment: Optional[int] = None):
    """Return processed complaints with optional filters."""
    if job_id not in complaint_store:
        raise HTTPException(404, "Job not found")

    processed = complaint_store[job_id]["processed"]
    if category:
        processed = [c for c in processed if c.get("analysis", {}).get("primary_category") == category]
    if min_sentiment:
        processed = [c for c in processed if c.get("analysis", {}).get("sentiment_score", 0) >= min_sentiment]

    return {"complaints": processed, "total": len(processed)}


@app.get("/api/jobs")
async def list_jobs():
    """List all processing jobs."""
    return {
        "jobs": [
            {
                "job_id": jid,
                "filename": complaint_store[jid]["filename"],
                "total": len(complaint_store[jid]["raw"]),
                "status": jobs[jid].status if jid in jobs else "unknown",
                "uploaded_at": complaint_store[jid]["uploaded_at"],
            }
            for jid in complaint_store
        ]
    }


LINKEDIN_JOB_ID = "linkedin-live"


@app.post("/api/jobs/sync-linkedin")
async def sync_linkedin_endpoint():
    """Poll LinkedIn for @RAKBANK complaints and merge into the social job.

    Also the local-dev target for what EventBridge triggers in production.
    """
    prior = complaint_store.get(LINKEDIN_JOB_ID, {})
    try:
        result = await li.sync_linkedin(llm_client, since=prior.get("cursor"))
    except li.LinkedInConfigError as e:
        raise HTTPException(503, str(e))
    except li.LinkedInTokenExpiredError:
        print("ALERT: LinkedIn Token Expired - Manual Refresh Required")
        raise HTTPException(401, "LinkedIn Token Expired - Manual Refresh Required")
    except li.LinkedInRateLimitError as e:
        raise HTTPException(429, str(e))
    except Exception as e:
        raise HTTPException(502, f"LinkedIn sync failed: {e}")

    merged = li.merge_complaints(prior.get("processed", []), result["complaints"])
    complaint_store[LINKEDIN_JOB_ID] = {
        "raw": merged,
        "processed": merged,
        "analytics": compute_analytics(merged),
        "uploaded_at": datetime.utcnow().isoformat(),
        "filename": "LinkedIn Live",
        "cursor": result["cursor"],
    }
    return {
        "job_id": LINKEDIN_JOB_ID,
        "fetched": result["fetched"],
        "new_complaints": len(result["complaints"]),
        "total_complaints": len(merged),
        "classified_by": result["classified_by"],
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
