import io
import json
import sys
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import Mock, call, mock_open

import pytest

from scraper import generate_data as feed


START = datetime(2026, 9, 28, 12, tzinfo=feed.DHAKA_TZ)
URL = "https://example.com/story"
LOGO = "https://example.com/logo.png"
IMAGE = "https://example.com/photo.jpg"
DETAIL_IMAGE = "https://example.com/detail.jpg"


def install_source(monkeypatch, slug, listings):
    fetch_article = Mock(return_value={"image_url": DETAIL_IMAGE, "paragraphs": ["Fetched summary"]})
    source = SimpleNamespace(
        discover_sections=lambda: [(section, section) for section in listings],
        list_articles=lambda section, edition_date: listings[section],
        get_cover_logo_url=lambda: LOGO,
        fetch_article=fetch_article,
    )
    monkeypatch.setitem(sys.modules, f"scraper.sources.{slug}", source)
    return fetch_article


def test_run_loads_previous_feed_once_and_fetches_only_unknown_url(monkeypatch):
    unknown = URL + "?edition=2"
    known_fetch = install_source(monkeypatch, "dhakatribune", {"main": [{"url": URL}]})
    unknown_fetch = install_source(monkeypatch, "dailywaadaa", {"main": [{"url": unknown}]})
    monkeypatch.setattr(feed.config, "SOURCES", ["dhakatribune", "dailywaadaa"])
    previous = {"articles": [{"articleUrl": URL, "imageUrl": IMAGE, "snippet": "Saved summary"}]}
    open_feed = Mock(return_value=io.BytesIO(json.dumps(previous).encode()))
    monkeypatch.setattr(feed, "urlopen", open_feed)
    output = mock_open()
    monkeypatch.setattr(feed, "open", output, raising=False)

    feed.main()

    open_feed.assert_called_once_with(feed.config.PREVIOUS_FEED_URL, timeout=feed.config.REQUEST_TIMEOUT)
    known_fetch.assert_not_called()
    unknown_fetch.assert_called_once_with(unknown)
    written = "".join(write.args[0] for write in output().write.call_args_list)
    by_url = {article["articleUrl"]: article for article in json.loads(written)["articles"]}
    assert (by_url[URL]["imageUrl"], by_url[URL]["snippet"]) == (IMAGE, "Saved summary")
    assert (by_url[unknown]["imageUrl"], by_url[unknown]["snippet"]) == (DETAIL_IMAGE, "Fetched summary")


@pytest.mark.parametrize(
    ("listing", "image", "snippet", "expected", "fetches"),
    [
        ({"thumbnail": DETAIL_IMAGE}, IMAGE, "Saved", (DETAIL_IMAGE, "Saved"), False),
        ({"summary": "Listing"}, IMAGE, "Saved", (IMAGE, "Listing"), False),
        ({}, LOGO, "Saved", (DETAIL_IMAGE, "Saved"), True),
        ({}, "ftp://example.com/photo.jpg", "Saved", (DETAIL_IMAGE, "Saved"), True),
        ({}, "https://", "Saved", (DETAIL_IMAGE, "Saved"), True),
        ({}, [IMAGE], 42, (DETAIL_IMAGE, "Fetched summary"), True),
        ({}, IMAGE, {"text": "Saved"}, (IMAGE, "Fetched summary"), True),
    ],
)
def test_feed_only_fills_missing_fields_with_usable_values(monkeypatch, listing, image, snippet, expected, fetches):
    fetch = install_source(monkeypatch, "dhakatribune", {"main": [{"url": URL, **listing}]})
    previous = {URL: {"imageUrl": image, "snippet": snippet}}

    article, = feed.collect_source_articles("dhakatribune", "2026-09-28", START, previous)

    assert (article["imageUrl"], article["snippet"]) == expected
    assert fetch.call_args_list == ([call(URL)] if fetches else [])


def test_age_cutoff_is_strict_and_applies_before_fetch_in_both_sections(monkeypatch):
    old = URL + "/old"
    old_sports = URL + "/old-sports"
    boundary = URL + "/boundary"
    invalid = URL + "/invalid"
    fetch = install_source(monkeypatch, "dhakatribune", {
        "main": [
            {"url": old, "listing_time": "2026-09-21T05:59:59Z"},
            {"url": boundary, "listing_time": "2026-09-21T06:00:00Z"},
        ],
        "sport/cricket": [
            {"url": old_sports, "listing_time": "2026-09-20T12:00:00+06:00"},
            {"url": invalid, "listing_time": "invalid"},
            {"url": URL},
        ],
    })

    articles = feed.collect_source_articles("dhakatribune", "2026-09-28", START)

    assert [article["articleUrl"] for article in articles] == [boundary, invalid, URL]
    assert [article["publishedAt"] for article in articles] == ["2026-09-21T06:00:00+00:00", None, None]
    assert fetch.call_args_list == [call(boundary), call(invalid), call(URL)]


@pytest.mark.parametrize(("slug", "date"), [("netranews", "2020-01-01"), ("thedissent", "1 January 2020")])
def test_exempt_sources_keep_old_items(monkeypatch, slug, date):
    fetch = install_source(monkeypatch, slug, {"main": [{"url": URL, "listing_time": date}]})

    article, = feed.collect_source_articles(slug, "2026-09-28", START)

    assert article["publishedAt"] == "2020-01-01T00:00:00+06:00"
    fetch.assert_called_once_with(URL)


@pytest.mark.parametrize("body", [b"invalid JSON", b'{"articles": {}}', b'{"articles": [null]}', None])
def test_invalid_or_unreadable_feed_warns_and_returns_empty_cache(monkeypatch, caplog, body):
    open_feed = Mock(side_effect=TimeoutError("feed timed out")) if body is None else Mock(return_value=io.BytesIO(body))
    monkeypatch.setattr(feed, "urlopen", open_feed)

    assert feed.load_previous_feed() == {}
    assert "Could not load previous feed" in caplog.text


def test_read_is_bounded_and_oversized_feed_is_ignored(monkeypatch, caplog):
    body = io.BytesIO(b'{"articles": []}')
    body.read = Mock(wraps=body.read)
    monkeypatch.setattr(feed, "urlopen", Mock(return_value=body))
    monkeypatch.setattr(feed, "MAX_PREVIOUS_FEED_BYTES", 8)

    assert feed.load_previous_feed() == {}
    body.read.assert_called_once_with(9)
    assert "feed exceeds size limit" in caplog.text
