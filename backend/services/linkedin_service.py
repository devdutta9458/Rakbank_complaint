"""
LinkedIn social-listening service.

Fetches posts/comments that mention or tag RAKBANK on LinkedIn, maps the
nested API JSON into our flat complaint schema, classifies each item as a
complaint (AI, with an offline heuristic fallback), and returns the ones
that are complaints normalized for the dashboard.

⚠️ Access note: organization mentions and post comments are served by
LinkedIn's Community Management API, which requires the app to be approved
for the LinkedIn Marketing/Community Management partner program. Endpoint
paths and the `LinkedIn-Version` header change over time — both are
configurable via env. Without approved credentials the fetch raises
LinkedInConfigError / LinkedInTokenExpiredError, and the caller degrades
gracefully rather than crashing.
"""
from __future__ import annotations

import asyncio
import logging
import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Awaitable, Callable, Optional

import httpx
import pandas as pd

logger = logging.getLogger("linkedin")

PLATFORM = "LinkedIn"
SCHEMA_COLUMNS = ["source_id", "timestamp", "author_name", "content", "platform", "url"]
_SEVERITY_TO_SENTIMENT = {"Low": 2, "Medium": 3, "High": 5}


# ── Exceptions ──────────────────────────────────────────────────────
class LinkedInError(Exception):
    """Base class for LinkedIn service failures."""


class LinkedInConfigError(LinkedInError):
    """Required credentials/config are missing."""


class LinkedInTokenExpiredError(LinkedInError):
    """Access token was rejected (HTTP 401) — needs a manual refresh."""


class LinkedInRateLimitError(LinkedInError):
    """Rate limited (HTTP 429) beyond the retry budget."""


# ── Config ──────────────────────────────────────────────────────────
@dataclass
class LinkedInConfig:
    access_token: str = ""
    organization_urn: str = ""
    api_version: str = "202405"
    base_url: str = "https://api.linkedin.com"
    # Endpoint paths are configurable because LinkedIn versions them.
    mentions_path: str = "/rest/organizationalEntityNotifications"
    comments_path: str = "/rest/socialActions"

    @classmethod
    def from_env(cls) -> "LinkedInConfig":
        return cls(
            access_token=os.getenv("LINKEDIN_ACCESS_TOKEN", "").strip(),
            organization_urn=os.getenv("LINKEDIN_ORGANIZATION_URN", "").strip(),
            api_version=os.getenv("LINKEDIN_API_VERSION", "202405").strip(),
        )

    def validate(self) -> None:
        missing = [
            name for name, val in (
                ("LINKEDIN_ACCESS_TOKEN", self.access_token),
                ("LINKEDIN_ORGANIZATION_URN", self.organization_urn),
            ) if not val
        ]
        if missing:
            raise LinkedInConfigError(
                "LinkedIn not configured: missing " + ", ".join(missing)
            )

    def headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.access_token}",
            "LinkedIn-Version": self.api_version,
            "X-Restli-Protocol-Version": "2.0.0",
        }


# ── Tolerant field access ───────────────────────────────────────────
def _get_path(obj: dict, path: str):
    """Walk a dotted path (`a.b.c`) through nested dicts; None if absent."""
    cur = obj
    for part in path.split("."):
        if not isinstance(cur, dict) or part not in cur:
            return None
        cur = cur[part]
    return cur


def _first(obj: dict, *paths: str):
    for p in paths:
        val = _get_path(obj, p)
        if val not in (None, ""):
            return val
    return None


def _to_iso(value) -> str:
    """Normalize a LinkedIn timestamp (epoch ms int, numeric str, or ISO) to ISO-8601 UTC."""
    if value is None:
        return datetime.now(timezone.utc).isoformat()
    if isinstance(value, (int, float)) or (isinstance(value, str) and value.isdigit()):
        ms = int(value)
        return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat()
    return str(value)


def _permalink(source_id: Optional[str], el: dict) -> str:
    explicit = _first(el, "permalink", "url")
    if explicit:
        return str(explicit)
    if source_id and "urn:li:" in str(source_id):
        return f"https://www.linkedin.com/feed/update/{source_id}"
    return "https://www.linkedin.com/company/rakbank/"


def map_elements(elements: list[dict]) -> pd.DataFrame:
    """Transform raw LinkedIn elements into the flat social schema DataFrame.

    Columns: [source_id, timestamp, author_name, content, platform, url].
    Field extraction is defensive — mentions and comments nest text and
    actor differently, so several candidate paths are tried per field.
    """
    rows = []
    for el in elements or []:
        if not isinstance(el, dict):
            continue
        source_id = _first(el, "id", "urn", "$URN", "entity", "object")
        content = _first(
            el,
            "message.text",
            "commentary",
            "text",
            "specificContent.com.linkedin.ugc.ShareContent.shareCommentary.text",
        )
        author = _first(
            el,
            "actor~.localizedName",
            "commenter~.localizedName",
            "author.name",
            "actor~.name",
        ) or _first(el, "actor", "commenter", "author") or "Unknown LinkedIn user"
        rows.append({
            "source_id": str(source_id) if source_id else "",
            "timestamp": _to_iso(_first(el, "created.time", "createdAt", "created", "lastModified.time")),
            "author_name": str(author),
            "content": (content or "").strip(),
            "platform": PLATFORM,
            "url": _permalink(source_id, el),
        })
    return pd.DataFrame(rows, columns=SCHEMA_COLUMNS)


# ── HTTP with resilience ────────────────────────────────────────────
SleepFn = Callable[[float], Awaitable[None]]


async def _request_with_retries(
    client: httpx.AsyncClient,
    cfg: LinkedInConfig,
    path: str,
    params: dict,
    *,
    sleep: SleepFn = asyncio.sleep,
    max_retries: int = 4,
) -> httpx.Response:
    """GET with exponential backoff on 429 and a hard stop on 401."""
    attempt = 0
    while True:
        resp = await client.get(path, params=params, headers=cfg.headers())
        status = resp.status_code

        if status == 401:
            logger.error("LinkedIn 401 Unauthorized — access token rejected")
            raise LinkedInTokenExpiredError("LinkedIn Token Expired - Manual Refresh Required")

        if status == 429:
            if attempt >= max_retries:
                raise LinkedInRateLimitError(
                    f"LinkedIn rate limit not cleared after {max_retries} retries"
                )
            retry_after = resp.headers.get("Retry-After")
            delay = int(retry_after) if (retry_after and str(retry_after).isdigit()) else min(2 ** attempt, 60)
            logger.warning("LinkedIn 429 — backing off %ss (retry %d/%d)", delay, attempt + 1, max_retries)
            await sleep(delay)
            attempt += 1
            continue

        if status >= 400:
            raise LinkedInError(f"LinkedIn API error {status}: {resp.text[:200]}")

        return resp


def _next_page_params(data: dict, params: dict) -> Optional[dict]:
    """Return the params for the next page, or None when exhausted.

    Handles the Community Management cursor style (`metadata.nextPageToken`)
    and the legacy offset style (`paging.start`/`count`/`total`).
    """
    token = _get_path(data, "metadata.nextPageToken")
    if token:
        return {**params, "pageToken": token}

    paging = data.get("paging") or {}
    start, count, total = paging.get("start"), paging.get("count"), paging.get("total")
    if None not in (start, count, total) and (start + count) < total:
        return {**params, "start": start + count, "count": count}
    return None


async def _paged_get(
    client: httpx.AsyncClient,
    cfg: LinkedInConfig,
    path: str,
    params: dict,
    *,
    max_items: int,
    sleep: SleepFn = asyncio.sleep,
    max_retries: int = 4,
) -> list[dict]:
    """Follow pagination tokens and collect up to `max_items` elements."""
    collected: list[dict] = []
    page_params = dict(params)
    while len(collected) < max_items:
        resp = await _request_with_retries(client, cfg, path, page_params, sleep=sleep, max_retries=max_retries)
        data = resp.json()
        elements = data.get("elements") or data.get("data") or []
        for el in elements:
            collected.append(el)
            if len(collected) >= max_items:
                return collected
        nxt = _next_page_params(data, page_params)
        if not nxt:
            break
        page_params = nxt
    return collected


async def fetch_raw_items(
    cfg: LinkedInConfig,
    *,
    since: Optional[str] = None,
    max_items: int = 200,
    http_client: Optional[httpx.AsyncClient] = None,
    sleep: SleepFn = asyncio.sleep,
) -> list[dict]:
    """Fetch org mentions + comments on RAKBANK posts since `since` (ISO)."""
    cfg.validate()
    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(base_url=cfg.base_url, timeout=30)
    try:
        base = {"organization": cfg.organization_urn, "count": 50}
        if since:
            base["since"] = since
        mentions = await _paged_get(client, cfg, cfg.mentions_path, base, max_items=max_items, sleep=sleep)
        comments = await _paged_get(client, cfg, cfg.comments_path, base, max_items=max_items, sleep=sleep)
        return mentions + comments
    finally:
        if owns_client:
            await client.aclose()


# ── Normalization ───────────────────────────────────────────────────
def _sentiment_from(analysis: dict) -> int:
    sc = analysis.get("sentiment_score")
    if isinstance(sc, int) and 1 <= sc <= 5:
        return sc
    return _SEVERITY_TO_SENTIMENT.get(analysis.get("severity", "Medium"), 3)


def _to_complaint_entry(row: dict, analysis: dict) -> dict:
    """Fold a classified social row into the dashboard complaint schema."""
    return {
        "complaint_id": row.get("source_id") or f"LI-{abs(hash(row.get('content',''))) % 10**8}",
        "raised_date": row.get("timestamp"),
        "channel": "Social Media",
        "description": row.get("content", ""),
        "platform": PLATFORM,
        "url": row.get("url"),
        "author_name": row.get("author_name"),
        "analysis": {
            "primary_category": analysis.get("primary_category", "General"),
            "sub_issue": analysis.get("sub_issue", "Reported via social media"),
            "sentiment_score": _sentiment_from(analysis),
            "severity": analysis.get("severity", "Medium"),
            "extracted_entities": {
                "atm_id": None, "error_code": None, "branch_name": None,
                "merchant": None, "amount": None,
            },
            "actionable_resolution": analysis.get("actionable_resolution")
            or "Acknowledge publicly and route to the relevant RAKBANK service team.",
        },
    }


async def _classify(llm_client, rows: list[dict], batch_size: int = 15) -> tuple[list[dict], str]:
    """Classify rows via the LLM, falling back to the heuristic per batch on failure.

    Returns (analyses, mode) where mode ∈ {"ai", "heuristic", "mixed"}.
    """
    from services.llm import social_heuristic  # local import avoids a cycle

    analyses: list[dict] = []
    used_ai = used_heuristic = False
    for i in range(0, len(rows), batch_size):
        batch = rows[i:i + batch_size]
        try:
            result = await llm_client.classify_social_posts(batch)
            if len(result) != len(batch):  # ragged response → don't trust it
                raise ValueError("classification count mismatch")
            analyses.extend(result)
            used_ai = True
        except Exception:
            logger.warning("Social AI classification failed; using heuristic for %d posts", len(batch), exc_info=True)
            analyses.extend(social_heuristic(r.get("content", "")) for r in batch)
            used_heuristic = True
    mode = "mixed" if (used_ai and used_heuristic) else ("ai" if used_ai else "heuristic")
    return analyses, mode


async def sync_linkedin(
    llm_client,
    *,
    cfg: Optional[LinkedInConfig] = None,
    since: Optional[str] = None,
    max_items: int = 200,
    http_client: Optional[httpx.AsyncClient] = None,
    sleep: SleepFn = asyncio.sleep,
) -> dict:
    """End-to-end sync: fetch → map → classify → filter → normalize.

    Returns {fetched, complaints, classified_by, cursor}. Raises
    LinkedInConfigError / LinkedInTokenExpiredError / LinkedInRateLimitError
    for the caller to translate into an HTTP status.
    """
    cfg = cfg or LinkedInConfig.from_env()
    elements = await fetch_raw_items(
        cfg, since=since, max_items=max_items, http_client=http_client, sleep=sleep
    )

    df = map_elements(elements)
    df = df[df["content"].str.strip() != ""]           # drop empty posts
    df = df.drop_duplicates(subset=["source_id"], keep="first")
    rows = df.to_dict("records")

    if not rows:
        return {"fetched": 0, "complaints": [], "classified_by": "none", "cursor": _now_iso()}

    analyses, mode = await _classify(llm_client, rows)

    complaints = [
        _to_complaint_entry(row, a)
        for row, a in zip(rows, analyses)
        if a.get("is_complaint") or a.get("classification") == "Complaint"
    ]
    return {
        "fetched": len(rows),
        "complaints": complaints,
        "classified_by": mode,
        "cursor": _now_iso(),
    }


def merge_complaints(existing: list[dict], new: list[dict]) -> list[dict]:
    """Union existing + new complaints, deduped by complaint_id (new wins)."""
    by_id = {c.get("complaint_id"): c for c in existing}
    for c in new:
        by_id[c.get("complaint_id")] = c
    return list(by_id.values())


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
