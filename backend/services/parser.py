"""
File Ingestion & Analytics Aggregation Engine.
"""

import pandas as pd
from datetime import datetime, timedelta
from collections import Counter
from typing import Any
import io


REQUIRED_COLUMNS = {"complaint_id", "raised_date", "channel", "description"}
VALID_CATEGORIES = [
    "Digital Onboarding", "ATM Disputes", "Balance Transfers",
    "Cards", "Account Services", "Remittances", "Loans/Mortgages"
]


def parse_upload(file_bytes: bytes, filename: str) -> list[dict]:
    """Parse uploaded CSV or XLSX into a list of complaint dicts."""
    if filename.endswith(".csv"):
        df = pd.read_csv(io.BytesIO(file_bytes))
    elif filename.endswith((".xlsx", ".xls")):
        df = pd.read_excel(io.BytesIO(file_bytes))
    else:
        raise ValueError(f"Unsupported file type: {filename}")

    # Normalize column names
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]

    missing = REQUIRED_COLUMNS - set(df.columns)
    if missing:
        raise ValueError(f"Missing required columns: {missing}")

    df["raised_date"] = pd.to_datetime(df["raised_date"], errors="coerce")
    records = df.to_dict(orient="records")

    # Clean up NaN
    for r in records:
        for k, v in r.items():
            if pd.isna(v):
                r[k] = None
        if r.get("raised_date"):
            r["raised_date"] = r["raised_date"].isoformat()

    return records


def compute_analytics(processed: list[dict]) -> dict[str, Any]:
    """Compute aggregate analytics from processed complaint data."""
    total = len(processed)
    if total == 0:
        return {"total": 0, "avg_sentiment": 0, "categories": {}, "daily_volumes": [], "anomalies": [], "top_sub_issues": [], "escalation_rate": 0}

    # Sentiment
    sentiments = [c.get("analysis", {}).get("sentiment_score", 3) for c in processed]
    avg_sentiment = round(sum(sentiments) / len(sentiments), 2)

    # Escalation rate (sentiment 4 or 5)
    escalated = sum(1 for s in sentiments if s >= 4)
    escalation_rate = round((escalated / total) * 100, 1)

    # Category distribution
    cats = [c.get("analysis", {}).get("primary_category", "Unknown") for c in processed]
    cat_counts = Counter(cats)
    categories = {k: {"count": v, "percentage": round((v / total) * 100, 1)} for k, v in cat_counts.most_common()}

    # Sub-issue ranking
    sub_issues = [c.get("analysis", {}).get("sub_issue", "Unknown") for c in processed]
    top_sub_issues = [{"issue": k, "count": v} for k, v in Counter(sub_issues).most_common(10)]

    # Daily volumes
    daily = {}
    for c in processed:
        date_str = c.get("raised_date", "")
        if date_str:
            day = date_str[:10]
            daily[day] = daily.get(day, 0) + 1
    daily_volumes = [{"date": k, "count": v} for k, v in sorted(daily.items())]

    # Anomaly detection: >400% spike vs trailing 7-day avg
    anomalies = _detect_anomalies(daily_volumes)

    # Channel breakdown
    channels = [c.get("channel", "Unknown") for c in processed]
    channel_dist = {k: v for k, v in Counter(channels).most_common()}

    # Emerging clusters: group by sub_issue in recent window
    emerging = _detect_emerging_clusters(processed)

    return {
        "total": total,
        "avg_sentiment": avg_sentiment,
        "escalation_rate": escalation_rate,
        "categories": categories,
        "top_sub_issues": top_sub_issues,
        "daily_volumes": daily_volumes,
        "anomalies": anomalies,
        "channels": channel_dist,
        "emerging_clusters": emerging,
    }


def _detect_anomalies(daily_volumes: list[dict]) -> list[dict]:
    """Detect days with >400% volume relative to 7-day trailing average."""
    anomalies = []
    counts = {d["date"]: d["count"] for d in daily_volumes}
    sorted_dates = sorted(counts.keys())

    for i, date in enumerate(sorted_dates):
        if i < 3:
            continue
        window = sorted_dates[max(0, i - 7):i]
        avg = sum(counts[d] for d in window) / len(window)
        if avg > 0 and counts[date] / avg >= 4.0:
            anomalies.append({
                "date": date,
                "count": counts[date],
                "trailing_avg": round(avg, 1),
                "spike_factor": round(counts[date] / avg, 1),
            })
    return anomalies


def _detect_emerging_clusters(processed: list[dict]) -> list[dict]:
    """Find sub-issues with unusual recent concentration."""
    if not processed:
        return []

    # Look at complaints in the most recent 4-day window
    dates = []
    for c in processed:
        d = c.get("raised_date", "")
        if d:
            dates.append(d[:10])
    if not dates:
        return []

    max_date = max(dates)
    try:
        cutoff = (datetime.fromisoformat(max_date) - timedelta(days=4)).isoformat()[:10]
    except Exception:
        return []

    recent_issues = []
    for c in processed:
        d = c.get("raised_date", "")
        if d and d[:10] >= cutoff:
            sub = c.get("analysis", {}).get("sub_issue", "")
            desc_snippet = c.get("description", "")[:80]
            if sub:
                recent_issues.append({
                    "sub_issue": sub,
                    "snippet": desc_snippet,
                    "platform": c.get("platform"),
                })

    issue_counts = Counter(item["sub_issue"] for item in recent_issues)
    clusters = []
    for issue, count in issue_counts.most_common(5):
        if count >= 3:
            match = next((r for r in recent_issues if r["sub_issue"] == issue), None)
            clusters.append({
                "sub_issue": issue,
                "count_in_window": count,
                "window_days": 4,
                "sample_snippet": match["snippet"] if match else "",
                "platform": match["platform"] if match else None,
            })
    return clusters
