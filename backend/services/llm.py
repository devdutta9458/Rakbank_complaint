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

    async def _call_anthropic(self, user_message: str) -> list[dict]:
        client = self._get_anthropic_client()
        response = await asyncio.to_thread(
            client.messages.create,
            model=os.getenv("LLM_MODEL", "claude-sonnet-5"),
            max_tokens=8192,
            # Classification pipeline: skip adaptive thinking for speed/cost
            # (on Sonnet 5, omitting `thinking` would run adaptive by default).
            thinking={"type": "disabled"},
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_message}],
        )
        text = next(b.text for b in response.content if b.type == "text")
        return self._parse_response(text)

    async def _call_bedrock(self, user_message: str) -> list[dict]:
        """AWS Bedrock integration — swap-ready."""
        import boto3

        bedrock = boto3.client(
            service_name="bedrock-runtime",
            region_name=os.getenv("AWS_REGION", "us-east-1"),
        )
        body = json.dumps({
            "anthropic_version": "bedrock-2023-05-31",
            "max_tokens": 4096,
            "system": SYSTEM_PROMPT,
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
