"""
LLM Client Wrapper — architected for seamless swap between local Anthropic SDK
and AWS Bedrock (boto3). Toggle via LLM_PROVIDER env var.
"""

import os
import json
import asyncio
from typing import Optional

SYSTEM_PROMPT = """You are a banking complaint analysis engine for RAKBANK (UAE).
You receive raw, unstructured customer complaint descriptions from our IBPS system.

For EACH complaint, you MUST return a JSON object with EXACTLY these fields:

{
  "primary_category": one of ["Digital Onboarding", "ATM Disputes", "Balance Transfers", "Cards", "Account Services", "Remittances", "Loans/Mortgages"],
  "sub_issue": a specific root cause string (e.g. "EID scanning timeout", "Cash not dispensed but debited", "Card blocked after international transaction"),
  "sentiment_score": integer 1-5 where 1=Calm/Inquiry, 2=Mild Frustration, 3=Moderate, 4=Frustrated/Angry, 5=Highly Escalated/Threatening to leave,
  "extracted_entities": { "atm_id": string|null, "error_code": string|null, "branch_name": string|null, "merchant": string|null, "amount": string|null },
  "actionable_resolution": a concise operational step for the resolving team based on standard banking procedures
}

RULES:
- Output ONLY valid JSON. No markdown, no explanation.
- If processing multiple complaints, return a JSON array.
- Be precise with category assignment. If unsure, pick the closest match.
- Sentiment scoring must reflect the emotional intensity of the language used.
- Extract ALL identifiable entities (ATM IDs like #ATM0942, error codes like E503, branch names, amounts).
"""


# Short-form social posts are not IBPS tickets: they may be praise, an idle
# question, or a genuine complaint. This prompt classifies intent first, then
# only enriches the ones that are complaints.
SOCIAL_SYSTEM_PROMPT = """You are a social-media triage engine for RAKBANK (UAE).
You receive short public posts and comments from LinkedIn that mention or tag RAKBANK.

For EACH item, return a JSON object with EXACTLY these fields:

{
  "classification": one of ["Complaint", "Inquiry", "Praise"],
  "is_complaint": boolean (true only when classification is "Complaint"),
  "primary_category": one of ["Digital Onboarding", "ATM Disputes", "Balance Transfers", "Cards", "Account Services", "Remittances", "Loans/Mortgages", "General"],
  "sub_issue": short root cause (e.g. "App login failure", "Card declined abroad", "Account locked"); "" if not a complaint,
  "severity": one of ["Low", "Medium", "High"] (High = fraud/loss/threat to leave; use "Low" for non-complaints),
  "sentiment_score": integer 1-5 (1=Praise/Calm, 3=Moderate, 5=Highly Escalated),
  "actionable_resolution": concise next step for the social-media team; "" if not a complaint
}

RULES:
- Output ONLY valid JSON. For multiple items return a JSON array in the same order.
- Praise and neutral questions are NOT complaints (is_complaint=false).
- A complaint is any expression of a problem, failure, loss, or dissatisfaction with RAKBANK services.
- Be robust to sarcasm ("wonderful, my money vanished again") — judge intent, not surface politeness.
"""

# Keyword lexicons for the offline heuristic (used when the AI is unreachable).
_COMPLAINT_WORDS = (
    "fail", "failed", "down", "crash", "stuck", "error", "worst", "terrible",
    "scam", "fraud", "unacceptable", "blocked", "declined", "not working",
    "doesn't work", "cannot", "can't", "unable", "delay", "delayed", "charged",
    "debited", "refund", "stolen", "unauthorized", "unauthorised", "poor",
    "disappointed", "ridiculous", "angry", "furious", "waiting", "no response",
    "horrible", "useless", "complaint", "issue", "problem",
)
_PRAISE_WORDS = (
    "thank", "thanks", "great", "excellent", "love", "amazing", "best",
    "appreciate", "helpful", "awesome", "wonderful experience", "kudos",
    "well done", "brilliant service",
)
_HIGH_SEVERITY_WORDS = (
    "fraud", "scam", "stolen", "unauthorized", "unauthorised", "legal",
    "closing my account", "worst", "unacceptable", "furious", "lawyer",
    "police", "lost money", "money gone", "vanished",
)
_SEVERITY_TO_SENTIMENT = {"Low": 2, "Medium": 3, "High": 5}
_SOCIAL_CATEGORY_HINTS = {
    "Cards": ("card", "credit card", "debit", "visa", "mastercard", "declined"),
    "ATM Disputes": ("atm", "cash", "dispense", "withdraw"),
    "Digital Onboarding": ("app", "login", "sign up", "signup", "register", "eid", "uae pass", "otp"),
    "Balance Transfers": ("transfer", "balance", "stuck transfer", "fund"),
    "Remittances": ("remit", "remittance", "exchange", "send money", "forex"),
    "Loans/Mortgages": ("loan", "mortgage", "emi", "installment"),
    "Account Services": ("account", "salary", "statement", "branch", "deposit"),
}


def social_heuristic(text: str) -> dict:
    """Offline classifier for a single social post — the AI-down fallback.

    Keyword matching tuned to RAKBANK service complaints ("app down",
    "stuck transfer", "Rakbank fail"). Deterministic, so results are stable.
    """
    t = (text or "").lower()
    is_complaint = any(w in t for w in _COMPLAINT_WORDS)
    is_praise = any(w in t for w in _PRAISE_WORDS)

    if is_complaint:
        classification = "Complaint"
    elif is_praise:
        classification = "Praise"
    else:
        classification = "Inquiry"

    if classification != "Complaint":
        return {
            "classification": classification,
            "is_complaint": False,
            "primary_category": "General",
            "sub_issue": "",
            "severity": "Low",
            "sentiment_score": 1 if classification == "Praise" else 2,
            "actionable_resolution": "",
        }

    category = "General"
    for cat, hints in _SOCIAL_CATEGORY_HINTS.items():
        if any(h in t for h in hints):
            category = cat
            break

    severity = "High" if any(w in t for w in _HIGH_SEVERITY_WORDS) else "Medium"
    return {
        "classification": "Complaint",
        "is_complaint": True,
        "primary_category": category,
        "sub_issue": "Reported via social media",
        "severity": severity,
        "sentiment_score": _SEVERITY_TO_SENTIMENT[severity],
        "actionable_resolution": (
            "Acknowledge publicly and move the customer to a private channel; "
            "route to the relevant RAKBANK service team for resolution."
        ),
    }


class LLMClient:
    """Unified LLM client. Supports 'anthropic' and 'bedrock' providers."""

    def __init__(self, provider: Optional[str] = None):
        self.provider = provider or os.getenv("LLM_PROVIDER", "anthropic")
        self._client = None

    def _get_anthropic_client(self):
        if self._client is None:
            from anthropic import Anthropic
            self._client = Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY", ""))
        return self._client

    async def analyze_complaints(self, complaints: list[dict]) -> list[dict]:
        """Analyze a batch of complaints via the configured LLM provider."""
        descriptions = []
        for i, c in enumerate(complaints):
            desc = c.get("description", "No description provided")
            cid = c.get("complaint_id", f"unknown_{i}")
            descriptions.append(f"[Complaint {cid}]: {desc}")

        user_message = (
            "Analyze the following customer complaints and return a JSON array "
            "with one object per complaint in the same order:\n\n"
            + "\n\n".join(descriptions)
        )

        if self.provider == "bedrock":
            return await self._call_bedrock(user_message)
        else:
            return await self._call_anthropic(user_message)

    async def classify_social_posts(self, posts: list[dict]) -> list[dict]:
        """Classify short social posts as Complaint/Inquiry/Praise (+ severity).

        `posts` items are the mapped social schema (see linkedin_service);
        only `content` is needed here. Returns one analysis dict per post,
        in order. Raises on transport failure so the caller can fall back to
        `social_heuristic` per post.
        """
        lines = []
        for i, p in enumerate(posts):
            content = (p.get("content") or "").replace("\n", " ").strip()
            lines.append(f"[Post {i}]: {content}")

        user_message = (
            "Classify each social post below. Return a JSON array with one "
            "object per post, in the same order:\n\n" + "\n\n".join(lines)
        )

        if self.provider == "bedrock":
            return await self._call_bedrock(user_message, system_prompt=SOCIAL_SYSTEM_PROMPT)
        return await self._call_anthropic(user_message, system_prompt=SOCIAL_SYSTEM_PROMPT)

    async def _call_anthropic(self, user_message: str, system_prompt: str = SYSTEM_PROMPT) -> list[dict]:
        client = self._get_anthropic_client()
        response = await asyncio.to_thread(
            client.messages.create,
            model=os.getenv("LLM_MODEL", "claude-sonnet-5"),
            max_tokens=8192,
            # Classification pipeline: skip adaptive thinking for speed/cost
            # (on Sonnet 5, omitting `thinking` would run adaptive by default).
            thinking={"type": "disabled"},
            system=system_prompt,
            messages=[{"role": "user", "content": user_message}],
        )
        text = next(b.text for b in response.content if b.type == "text")
        return self._parse_response(text)

    async def _call_bedrock(self, user_message: str, system_prompt: str = SYSTEM_PROMPT) -> list[dict]:
        """AWS Bedrock integration — swap-ready."""
        import boto3

        bedrock = boto3.client(
            service_name="bedrock-runtime",
            region_name=os.getenv("AWS_REGION", "us-east-1"),
        )
        body = json.dumps({
            "anthropic_version": "bedrock-2023-05-31",
            "max_tokens": 4096,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_message}],
        })
        response = await asyncio.to_thread(
            bedrock.invoke_model,
            body=body,
            modelId=os.getenv("LLM_MODEL_BEDROCK", "anthropic.claude-sonnet-5"),
            accept="application/json",
            contentType="application/json",
        )
        result = json.loads(response["body"].read())
        text = result["content"][0]["text"]
        return self._parse_response(text)

    @staticmethod
    def _parse_response(text: str) -> list[dict]:
        text = text.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1] if "\n" in text else text[3:]
            if text.endswith("```"):
                text = text[:-3]
            text = text.strip()
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return [parsed]
        return parsed
