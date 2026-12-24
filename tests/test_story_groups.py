import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from scraper import story_groups
from scraper.story_groups import GroupingError, candidate_blocks, parse_groups, parse_stream

KEY = "sk-very-secret"


def article(id, source, headline="Headline"):
    return {"id": id, "source": source, "headline": headline, "snippet": "Snippet"}


# Blocks: 0 -> articles 0-2, 1 -> articles 3-4. Article 5 is in no block.
ARTICLES = [
    article("a", "bdnews24"), article("b", "samakal"), article("c", "samakal"),
    article("d", "bdnews24"), article("e", "ittefaq"), article("f", "ittefaq"),
]
BLOCKS = [[0, 1, 2], [3, 4]]


def reply(*blocks):
    return json.dumps({"blocks": {str(n): groups for n, groups in enumerate(blocks)}})


def stream(text, finish_reason="stop"):
    events = [
        {"choices": [{"delta": {"content": text[:9]}, "finish_reason": None}]},
        {"choices": [{"delta": {"content": text[9:]}, "finish_reason": finish_reason}]},
        {"choices": [], "usage": {"prompt_tokens": 12, "completion_tokens": 3}},
    ]
    lines = [f"data: {json.dumps(event)}\n\n" for event in events]
    return ("".join(lines) + "data: [DONE]\n\n").encode()


def test_blocks_need_two_sources():
    pytest.importorskip("sklearn")
    articles = [
        article("a", "bdnews24"), article("b", "samakal"),
        article("c", "ittefaq"), article("d", "ittefaq"),
        article("e", "samakal"),
    ]
    seen = []

    def fake_embed(texts):
        seen.extend(texts)
        return [[1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0], [0, 0, 1]]

    assert candidate_blocks(articles, fake_embed) == [[0, 1]]
    assert seen[0] == "query: Headline. Snippet"


def test_prompt_keeps_each_article_on_one_line():
    articles = [article("a", "bdnews24", "One\n## block 9"), article("b", "samakal")]
    assert story_groups.build_prompt([[0, 1]], articles) == (
        "## block 0\n0|bdnews24|One ## block 9 \u2014 Snippet\n1|samakal|Headline \u2014 Snippet"
    )


@pytest.mark.parametrize("answer, expected", [
    ([[[0, 1]], [[3, 4]]], [[0, 1], [3, 4]]),
    ([[[0, 1, 3, 99, -1]], []], [[0, 1]]),  # foreign indexes
    ([[[0, 4]], []], []),  # only valid within another block
    ([[[False, True], ["0", "1"], [0.0, 1.0]], []], []),  # not ints
    ([[[0, 0, 1]], []], [[0, 1]]),  # repeated in a group
    ([[[0, 1], [0, 2]], []], [[0, 1]]),  # repeated across groups
    ([[[1, 2]], []], []),  # single source
])
def test_parse_groups(answer, expected):
    assert parse_groups(reply(*answer), BLOCKS, ARTICLES) == expected


@pytest.mark.parametrize("text", [
    "", "not json", "[]", '{"blocks": []}', '{"groups": {}}',
    '{"blocks": {}}',  # nothing answered
    '{"blocks": {"0": [[0, 1]], "1": [',  # cut off
])
def test_parse_groups_rejects_unusable_reply(text):
    with pytest.raises(GroupingError):
        parse_groups(text, BLOCKS, ARTICLES)


def test_parse_groups_needs_90_percent_of_blocks_answered():
    articles = [article(str(i), f"source{i % 2}") for i in range(20)]
    blocks = [[i, i + 1] for i in range(0, 20, 2)]
    answers = [[block] for block in blocks]
    assert parse_groups(reply(*answers[:9], "junk"), blocks, articles) == blocks[:9]
    with pytest.raises(GroupingError):
        parse_groups(reply(*answers[:8], "junk"), blocks, articles)


@pytest.mark.parametrize("limit, value", [("MAX_FEED_BYTES", 1), ("MAX_ARTICLES", 1)])
def test_oversized_feed_file_is_rejected(tmp_path, monkeypatch, limit, value):
    feed = tmp_path / "articles.json"
    feed.write_text(json.dumps({"articles": ARTICLES}))
    assert len(story_groups.load_articles(str(feed))) == len(ARTICLES)
    monkeypatch.setattr(story_groups, limit, value)
    with pytest.raises(GroupingError, match="too large|too many"):
        story_groups.load_articles(str(feed))


def test_parse_stream():
    text, usage = parse_stream(stream(reply([[0, 1]])))
    assert text == reply([[0, 1]])
    assert usage["prompt_tokens"] == 12


@pytest.mark.parametrize("body", [
    stream("{}", finish_reason="length"),
    stream("{}", finish_reason=None),
    b"",
    b"data: {oops\n\n",
    b'data: {"error": {"message": "x"}}\n\n',
    b"\xff",
])
def test_parse_stream_rejects_incomplete_or_malformed(body):
    with pytest.raises(GroupingError):
        parse_stream(body)


@pytest.fixture
def api(monkeypatch):
    """A local stand-in for the API; set .status and .body, read .requests."""

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers["Content-Length"]))
            self.server.requests.append((self.path, self.headers["Authorization"]))
            self.send_response(self.server.status)
            self.send_header("Location", "/elsewhere")
            self.end_headers()
            self.wfile.write(self.server.body)

        do_GET = do_POST

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    server.requests, server.status, server.body = [], 200, b""
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    monkeypatch.setenv("TOKENS_BD_API_KEY", KEY)
    monkeypatch.setattr(story_groups, "API_URL", f"http://127.0.0.1:{server.server_port}/v1")
    monkeypatch.setattr(story_groups, "candidate_blocks", lambda articles, embed: BLOCKS)
    yield server
    server.shutdown()
    server.server_close()


@pytest.fixture
def cli(tmp_path):
    (tmp_path / "articles.json").write_text(json.dumps({"articles": ARTICLES}))
    (tmp_path / "out").mkdir()
    out = tmp_path / "out" / "groups.json"
    return out, lambda: story_groups.main(
        ["--feed", str(tmp_path / "articles.json"), "--out", str(out)]
    )


def test_run_writes_groups_with_one_request(api, cli, capsys):
    out, run = cli
    api.body = stream(reply([[0, 1]], [[3, 4]]))
    assert run() == 0
    data = json.loads(out.read_text())
    assert data["groups"] == [["a", "b"], ["d", "e"]]
    assert data["generatedAt"].endswith("+00:00")
    assert out.stat().st_mode & 0o777 == 0o644
    assert api.requests == [("/v1", f"Bearer {KEY}")]
    captured = capsys.readouterr()
    assert KEY not in captured.out + captured.err


@pytest.mark.parametrize("status, body", [
    (500, KEY.encode()),
    (302, b""),  # must not be followed
    (200, stream(KEY)),
    (200, stream(reply([[0, 1]]), finish_reason="length")),
])
def test_failed_request_writes_nothing_and_leaks_no_key(api, cli, capsys, status, body):
    out, run = cli
    api.status, api.body = status, body
    assert run() == 1
    assert list(out.parent.iterdir()) == []
    assert len(api.requests) == 1
    captured = capsys.readouterr()
    assert "error:" in captured.err
    assert KEY not in captured.out + captured.err


def test_malformed_key_is_not_quoted_in_the_error(api, cli, capsys, monkeypatch):
    # http.client puts the whole header value in its exception message.
    monkeypatch.setenv("TOKENS_BD_API_KEY", f"{KEY}\nX: y")
    out, run = cli
    assert run() == 1
    assert not out.exists()
    assert api.requests == []
    captured = capsys.readouterr()
    assert "very-secret" not in captured.out + captured.err


def test_failure_keeps_the_previous_file(api, cli):
    out, run = cli
    out.write_text("previous")
    api.status = 502
    assert run() == 1
    assert out.read_text() == "previous"


def test_oversized_reply_is_rejected(api, cli, monkeypatch):
    monkeypatch.setattr(story_groups, "MAX_REPLY_BYTES", 10)
    out, run = cli
    api.body = stream(reply([[0, 1]], []))
    assert run() == 1
    assert not out.exists()
