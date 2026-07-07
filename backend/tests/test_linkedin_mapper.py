"""Data-mapper tests using mock LinkedIn payloads that @-mention RAKBANK."""
from services.linkedin_service import (
    SCHEMA_COLUMNS,
    PLATFORM,
    map_elements,
    _to_iso,
    _permalink,
    _first,
)

# A mention: user tags @RAKBANK in a complaint post.
MENTION = {
    "id": "urn:li:activity:7212345678901234567",
    "created": {"time": 1719792000000},  # 2024-07-01T00:00:00Z
    "actor~": {"localizedName": "Aisha Khan"},
    "commentary": "@RAKBANK my app has been down for two days, fix it!",
}
# A comment on a RAKBANK post (different nesting + explicit permalink).
COMMENT = {
    "id": "urn:li:comment:(urn:li:activity:72123,98765)",
    "createdAt": 1719800000000,
    "commenter~": {"localizedName": "Omar Ali"},
    "message": {"text": "Thanks @Rakbank, great service today!"},
    "permalink": "https://www.linkedin.com/feed/update/urn:li:activity:72123",
}


def test_schema_and_platform():
    df = map_elements([MENTION, COMMENT])
    assert list(df.columns) == SCHEMA_COLUMNS
    assert len(df) == 2
    assert (df["platform"] == PLATFORM).all()


def test_field_extraction_across_shapes():
    df = map_elements([MENTION, COMMENT])
    m, c = df.iloc[0], df.iloc[1]
    assert m["author_name"] == "Aisha Khan"
    assert "app has been down" in m["content"]
    assert c["author_name"] == "Omar Ali"
    assert "great service" in c["content"]


def test_timestamp_epoch_to_iso():
    df = map_elements([MENTION])
    assert df.iloc[0]["timestamp"].startswith("2024-07-01")


def test_permalink_uses_explicit_then_constructs():
    df = map_elements([MENTION, COMMENT])
    # comment carries an explicit permalink
    assert df.iloc[1]["url"] == COMMENT["permalink"]
    # mention has none → constructed from the activity URN
    assert "urn:li:activity:7212345678901234567" in df.iloc[0]["url"]


def test_ignores_non_dicts_and_keeps_empty_dict():
    df = map_elements([{}, "not-a-dict", None, MENTION])
    # the empty dict yields a (mostly blank) row; junk is skipped
    assert len(df) == 2


def test_to_iso_variants():
    assert _to_iso(1719792000000).startswith("2024-07-01")
    assert _to_iso("1719792000000").startswith("2024-07-01")
    assert _to_iso("2025-01-02T03:04:05Z") == "2025-01-02T03:04:05Z"
    assert _to_iso(None)  # falls back to now(), non-empty


def test_first_and_permalink_fallbacks():
    assert _first({"a": {"b": "x"}}, "missing", "a.b") == "x"
    assert _first({}, "a", "b") is None
    # no urn, no permalink → company page fallback
    assert _permalink(None, {}) == "https://www.linkedin.com/company/rakbank/"
