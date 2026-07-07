"""Shared fixtures for the LinkedIn service tests."""
import httpx
import pytest

from services.linkedin_service import LinkedInConfig


async def _noop_sleep(_seconds):  # avoid real backoff delays in tests
    return None


@pytest.fixture
def noop_sleep():
    return _noop_sleep


@pytest.fixture
def cfg():
    return LinkedInConfig(
        access_token="test-token",
        organization_urn="urn:li:organization:99999",
        api_version="202405",
    )


def make_client(handler, base_url="https://api.linkedin.com"):
    """An httpx.AsyncClient whose responses come from `handler(request)`."""
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url=base_url)


class FakeLLM:
    """Stand-in for LLMClient.classify_social_posts."""

    def __init__(self, analyses=None, raise_exc=None):
        self._analyses = analyses
        self._raise = raise_exc
        self.calls = 0

    async def classify_social_posts(self, posts):
        self.calls += 1
        if self._raise:
            raise self._raise
        # Echo the canned analyses for the matching slice length.
        return self._analyses[: len(posts)]
