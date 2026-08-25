"""
LLM Client — Azure AI Language (Text Analytics) backend.
Provides real sentiment analysis, key phrase extraction, and NER for complaint analysis.
"""

import os
import re
import asyncio
from typing import Optional

_CATEGORY_KEYWORDS = {
    "Digital Onboarding": ["app", "login", "otp", "password", "register", "sign up", "signup",
                           "eid", "uae pass", "mobile app", "rakmobile", "update", "freeze", "crash"],
    "ATM Disputes": ["atm", "cash", "dispense", "dispensed", "withdraw", "withdrawal", "machine"],
    "Balance Transfers": ["transfer", "balance", "stuck", "fund", "payment", "transaction",
                          "debit", "debited", "credited", "credit"],
    "Cards": ["card", "credit card", "debit card", "visa", "mastercard", "blocked",
              "declined", "annual fee", "fee waiver", "chargeback"],
    "Remittances": ["remit", "remittance", "wire", "international transfer", "beneficiary",
                    "forex", "exchange", "send money", "swift", "pending"],
    "Loans/Mortgages": ["loan", "mortgage", "emi", "installment", "restructur",
                        "fixed deposit", "matured", "home loan"],
    "Account Services": ["account", "salary", "statement", "branch", "deposit", "cheque",
                         "check", "closure", "close", "certificate", "liability",
                         "notification", "alert", "overdraft"],
}

_SEVERITY_TO_SENTIMENT = {"Low": 2, "Medium": 3, "High": 5}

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
_SOCIAL_CATEGORY_HINTS = {
    "Cards": ("card", "credit card", "debit", "visa", "mastercard", "declined"),
    "ATM Disputes": ("atm", "cash", "dispense", "withdraw"),
    "Digital Onboarding": ("app", "login", "sign up", "signup", "register", "eid", "uae pass", "otp"),
    "Balance Transfers": ("transfer", "balance", "stuck transfer", "fund"),
    "Remittances": ("remit", "remittance", "exchange", "send money", "forex"),
    "Loans/Mortgages": ("loan", "mortgage", "emi", "installment"),
    "Account Services": ("account", "salary", "statement", "branch", "deposit"),
}


def _classify_category(text: str) -> str:
    t = text.lower()
    scores = {cat: sum(1 for kw in kws if kw in t) for cat, kws in _CATEGORY_KEYWORDS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] > 0 else "Account Services"


def _extract_sub_issue(text: str, key_phrases: list) -> str:
    if key_phrases:
        return "; ".join(kp for kp in key_phrases[:2] if len(kp) > 3)
    return (text[:60].strip() + "...") if len(text) > 60 else text.strip()


def _extract_entities_from_ner(ner_entities: list, text: str) -> dict:
    result = {"atm_id": None, "error_code": None, "branch_name": None, "merchant": None, "amount": None}
    for ent in ner_entities:
        category = ent.get("category", "")
        sub_cat = ent.get("subcategory", "")
        value = ent.get("text", "")
        if category == "Quantity" and sub_cat == "Currency" and not result["amount"]:
            result["amount"] = value
        elif category == "Location" and not result["branch_name"]:
            result["branch_name"] = value
        elif category == "Organization" and not result["merchant"]:
            result["merchant"] = value
    atm_match = re.search(r'atm\s*#?\s*([A-Z0-9]{4,10})', text, re.IGNORECASE)
    if atm_match:
        result["atm_id"] = atm_match.group(1)
    err_match = re.search(r'\b(E\d{3,4}|ERR[-_]?\d{3,4})\b', text, re.IGNORECASE)
    if err_match:
        result["error_code"] = err_match.group(1)
    if not result["amount"]:
        amt_match = re.search(r'(AED|USD|EUR)\s*[\d,]+(?:\.\d+)?', text, re.IGNORECASE)
        if amt_match:
            result["amount"] = amt_match.group(0)
    return result


def _sentiment_score_from_azure(sentiment: str, confidence_scores: dict) -> int:
    neg_score = confidence_scores.get("negative", 0)
    if sentiment.lower() == "positive":
        return 1
    elif sentiment.lower() == "neutral":
        return 2
    elif sentiment.lower() == "mixed":
        return 3
    elif sentiment.lower() == "negative":
        if neg_score > 0.9:
            return 5
        elif neg_score > 0.75:
            return 4
        return 3
    return 3


def _actionable_resolution(category: str) -> str:
    resolutions = {
        "Digital Onboarding": "Escalate to Digital Banking team. Check app version, clear cache, re-issue OTP.",
        "ATM Disputes": "Initiate ATM dispute case. Pull cash cassette log for ATM on transaction date/time.",
        "Balance Transfers": "Review transaction ledger. Initiate reversal if duplicate debit confirmed within 24h.",
        "Cards": "Verify card status in CBS. Unblock or waive fee per customer agreement. Replace if needed.",
        "Remittances": "Check SWIFT/transfer status with correspondent bank. Escalate if pending >2 business days.",
        "Loans/Mortgages": "Review loan account in LMS. Initiate reversal for duplicate EMI; issue corrected statement.",
        "Account Services": "Assign to branch/operations. Process closure, issue certificate, or reverse charges.",
    }
    return resolutions.get(category, "Route to relevant service team for investigation and resolution.")


def social_heuristic(text: str) -> dict:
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
    """Azure AI Language client for real complaint sentiment + entity analysis."""

    def __init__(self, provider=None):
        self.provider = "azure"
        self._client = None

    def _get_azure_client(self):
        if self._client is None:
            from azure.ai.textanalytics import TextAnalyticsClient
            from azure.core.credentials import AzureKeyCredential
            endpoint = os.getenv("AZURE_LANGUAGE_ENDPOINT",
                                 "https://rakbank-language.cognitiveservices.azure.com/")
            key = os.getenv("AZURE_LANGUAGE_KEY", "")
            self._client = TextAnalyticsClient(
                endpoint=endpoint,
                credential=AzureKeyCredential(key),
            )
        return self._client

    def _analyze_single(self, client, complaint: dict) -> dict:
        text = complaint.get("description", "No description provided")
        doc = [text]
        try:
            sent_results = client.analyze_sentiment(doc, show_opinion_mining=True)
            sr = sent_results[0]
            if sr.is_error:
                raise RuntimeError(sr.error.message)
            sentiment_label = sr.sentiment
            conf = {
                "positive": sr.confidence_scores.positive,
                "neutral": sr.confidence_scores.neutral,
                "negative": sr.confidence_scores.negative,
            }
        except Exception:
            sentiment_label = "negative"
            conf = {"positive": 0.1, "neutral": 0.1, "negative": 0.8}
        try:
            kp_results = client.extract_key_phrases(doc)
            kpr = kp_results[0]
            key_phrases = list(kpr.key_phrases) if not kpr.is_error else []
        except Exception:
            key_phrases = []
        try:
            ner_results = client.recognize_entities(doc)
            nerr = ner_results[0]
            ner_entities = [
                {"text": e.text, "category": e.category,
                 "subcategory": e.subcategory or "", "confidence_score": e.confidence_score}
                for e in nerr.entities
            ] if not nerr.is_error else []
        except Exception:
            ner_entities = []
        category = _classify_category(text)
        return {
            "primary_category": category,
            "sub_issue": _extract_sub_issue(text, key_phrases),
            "sentiment_score": _sentiment_score_from_azure(sentiment_label, conf),
            "extracted_entities": _extract_entities_from_ner(ner_entities, text),
            "actionable_resolution": _actionable_resolution(category),
        }

    async def analyze_complaints(self, complaints: list) -> list:
        client = self._get_azure_client()
        results = []
        for complaint in complaints:
            result = await asyncio.to_thread(self._analyze_single, client, complaint)
            results.append(result)
        return results

    async def classify_social_posts(self, posts: list) -> list:
        client = self._get_azure_client()
        results = []
        for post in posts:
            text = (post.get("content") or "").strip()
            try:
                sent_results = client.analyze_sentiment([text])
                sr = sent_results[0]
                if sr.is_error:
                    results.append(social_heuristic(text))
                    continue
                pos_conf = sr.confidence_scores.positive
                neg_conf = sr.confidence_scores.negative
                if pos_conf > 0.6:
                    classification, is_complaint = "Praise", False
                elif neg_conf > 0.4:
                    classification, is_complaint = "Complaint", True
                else:
                    classification, is_complaint = "Inquiry", False
                t = text.lower()
                is_high = any(w in t for w in _HIGH_SEVERITY_WORDS)
                severity = "High" if is_high else ("Medium" if is_complaint else "Low")
                category = "General"
                if is_complaint:
                    for cat, hints in _SOCIAL_CATEGORY_HINTS.items():
                        if any(h in t for h in hints):
                            category = cat
                            break
                results.append({
                    "classification": classification,
                    "is_complaint": is_complaint,
                    "primary_category": category,
                    "sub_issue": "Reported via social media" if is_complaint else "",
                    "severity": severity,
                    "sentiment_score": _SEVERITY_TO_SENTIMENT[severity],
                    "actionable_resolution": (
                        "Acknowledge publicly and route to service team." if is_complaint else ""
                    ),
                })
            except Exception:
                results.append(social_heuristic(text))
        return results
