"""Resilience tests: mock httpx 200 (pagination), 429 (backoff), 401 (halt)."""
import httpx
import pytest

from services import linkedin_service as li
from services.linkedin_service import (
    LinkedInTokenExpiredError,
    LinkedInRateLimitError,
    LinkedInError,
    _request_with_retries,
    _paged_get,
    _next_page_params,
)
from conftest import make_client


# ── 200 + pagination ────────────────────────────────────────────────
async def test_paged_get_follows_cursor(cfg, noop_sleep):
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(200, json={
                "elements": [{"id": "a"}, {"id": "b"}],
                "metadata": {"nextPageToken": "TOKEN2"},
            })
        return httpx.Response(200, json={"elements": [{"id": "c"}]})

    async with make_client(handler) as client:
        got = await _paged_get(client, cfg, cfg.mentions_path, {"count": 50},
                               max_items=100, sleep=noop_sleep)
    assert [e["id"] for e in got] == ["a", "b", "c"]
    assert calls["n"] == 2


async def test_paged_get_respects_max_items(cfg, noop_sleep):
    def handler(request):
        return httpx.Response(200, json={
            "elements": [{"id": "a"}, {"id": "b"}, {"id": "c"}],
            "metadata": {"nextPageToken": "MORE"},
        })

    async with make_client(handler) as client:
        got = await _paged_get(client, cfg, cfg.mentions_path, {}, max_items=2, sleep=noop_sleep)
    assert len(got) == 2


def test_next_page_params_offset_and_none():
    # offset style
    nxt = _next_page_params({"paging": {"start": 0, "count": 10, "total": 25}}, {})
    assert nxt == {"start": 10, "count": 10}
    # exhausted
    assert _next_page_params({"paging": {"start": 20, "count": 10, "total": 25}}, {}) is None
    assert _next_page_params({}, {}) is None


# ── 429 backoff ─────────────────────────────────────────────────────
async def test_429_then_success(cfg, noop_sleep):
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] <= 2:
            return httpx.Response(429, headers={"Retry-After": "0"}, json={})
        return httpx.Response(200, json={"elements": []})

    async with make_client(handler) as client:
        resp = await _request_with_retries(client, cfg, cfg.mentions_path, {}, sleep=noop_sleep)
    assert resp.status_code == 200
    assert calls["n"] == 3


async def test_429_exhausts_budget(cfg, noop_sleep):
    def handler(request):
        return httpx.Response(429, headers={"Retry-After": "0"}, json={})

    async with make_client(handler) as client:
        with pytest.raises(LinkedInRateLimitError):
            await _request_with_retries(client, cfg, cfg.mentions_path, {},
                                        sleep=noop_sleep, max_retries=2)


# ── 401 halt ────────────────────────────────────────────────────────
async def test_401_raises_token_expired(cfg, noop_sleep):
    def handler(request):
        return httpx.Response(401, json={"message": "expired"})

    async with make_client(handler) as client:
        with pytest.raises(LinkedInTokenExpiredError):
            await _request_with_retries(client, cfg, cfg.mentions_path, {}, sleep=noop_sleep)


async def test_generic_4xx_raises(cfg, noop_sleep):
    def handler(request):
        return httpx.Response(400, text="bad request")

    async with make_client(handler) as client:
        with pytest.raises(LinkedInError):
            await _request_with_retries(client, cfg, cfg.mentions_path, {}, sleep=noop_sleep)


# ── config guard ────────────────────────────────────────────────────
async def test_fetch_requires_config(noop_sleep):
    empty = li.LinkedInConfig()  # no token / urn
    with pytest.raises(li.LinkedInConfigError):
        await li.fetch_raw_items(empty, sleep=noop_sleep)


def test_config_headers_and_from_env(monkeypatch):
    monkeypatch.setenv("LINKEDIN_ACCESS_TOKEN", "tok")
    monkeypatch.setenv("LINKEDIN_ORGANIZATION_URN", "urn:li:organization:1")
    c = li.LinkedInConfig.from_env()
    c.validate()
    h = c.headers()
    assert h["Authorization"] == "Bearer tok"
    assert "LinkedIn-Version" in h
