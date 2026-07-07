"""End-to-end sync tests: AI classification, heuristic fallback, filtering."""
import httpx

from services import linkedin_service as li
from services.llm import social_heuristic
from conftest import make_client, FakeLLM


# Two posts: one complaint, one praise. Both @-mention RAKBANK.
ELEMENTS = [
    {
        "id": "urn:li:activity:111",
        "created": {"time": 1719792000000},
        "actor~": {"localizedName": "Aisha"},
        "commentary": "@RAKBANK the app is down and my transfer is stuck!",
    },
    {
        "id": "urn:li:activity:222",
        "created": {"time": 1719792100000},
        "actor~": {"localizedName": "Omar"},
        "commentary": "Thank you @Rakbank, brilliant service!",
    },
]

AI_ANALYSES = [
    {"classification": "Complaint", "is_complaint": True, "primary_category": "Digital Onboarding",
     "sub_issue": "App down", "severity": "High", "sentiment_score": 5,
     "actionable_resolution": "Escalate to digital channels."},
    {"classification": "Praise", "is_complaint": False, "primary_category": "General",
     "sub_issue": "", "severity": "Low", "sentiment_score": 1, "actionable_resolution": ""},
]


def _two_page_handler():
    """Return ELEMENTS on both the mentions and comments paths (single page each)."""
    def handler(request):
        # comments path returns nothing so the mention set isn't duplicated
        if "socialActions" in request.url.path:
            return httpx.Response(200, json={"elements": []})
        return httpx.Response(200, json={"elements": ELEMENTS})
    return handler


async def test_sync_ai_path_filters_non_complaints(cfg, noop_sleep):
    llm = FakeLLM(analyses=AI_ANALYSES)
    async with make_client(_two_page_handler()) as client:
        result = await li.sync_linkedin(llm, cfg=cfg, http_client=client, sleep=noop_sleep)

    assert result["fetched"] == 2
    assert result["classified_by"] == "ai"
    # only the complaint survives the filter
    assert len(result["complaints"]) == 1
    c = result["complaints"][0]
    assert c["platform"] == "LinkedIn"
    assert c["channel"] == "Social Media"
    assert c["analysis"]["primary_category"] == "Digital Onboarding"
    assert c["analysis"]["sentiment_score"] == 5
    assert c["url"].endswith("urn:li:activity:111")


async def test_sync_falls_back_to_heuristic_when_ai_down(cfg, noop_sleep):
    llm = FakeLLM(raise_exc=RuntimeError("anthropic timeout"))
    async with make_client(_two_page_handler()) as client:
        result = await li.sync_linkedin(llm, cfg=cfg, http_client=client, sleep=noop_sleep)

    assert result["classified_by"] == "heuristic"
    # heuristic still recognizes the complaint ("down", "stuck") and drops praise
    assert len(result["complaints"]) == 1
    assert result["complaints"][0]["analysis"]["severity"] in ("Medium", "High")


async def test_sync_empty_when_no_content(cfg, noop_sleep):
    def handler(request):
        return httpx.Response(200, json={"elements": [{"id": "x", "commentary": ""}]})
    llm = FakeLLM(analyses=[])
    async with make_client(handler) as client:
        result = await li.sync_linkedin(llm, cfg=cfg, http_client=client, sleep=noop_sleep)
    assert result["fetched"] == 0
    assert result["complaints"] == []


def test_merge_complaints_dedupes_by_id():
    a = [{"complaint_id": "1", "description": "old"}]
    b = [{"complaint_id": "1", "description": "new"}, {"complaint_id": "2", "description": "x"}]
    merged = li.merge_complaints(a, b)
    by_id = {c["complaint_id"]: c for c in merged}
    assert len(merged) == 2
    assert by_id["1"]["description"] == "new"  # new wins


# ── heuristic classifier ────────────────────────────────────────────
def test_heuristic_detects_complaint():
    r = social_heuristic("@Rakbank the app is down and my transfer is stuck")
    assert r["is_complaint"] is True
    assert r["classification"] == "Complaint"


def test_heuristic_high_severity_on_fraud():
    r = social_heuristic("Rakbank fraud! my money vanished, calling my lawyer")
    assert r["severity"] == "High"
    assert r["sentiment_score"] == 5


def test_heuristic_praise_and_inquiry():
    assert social_heuristic("Thank you Rakbank, great service!")["classification"] == "Praise"
    assert social_heuristic("What are your branch working hours?")["classification"] == "Inquiry"
    assert social_heuristic("Thank you Rakbank, great service!")["is_complaint"] is False


def test_heuristic_category_hint():
    r = social_heuristic("my rakbank card was declined abroad again")
    assert r["primary_category"] == "Cards"
