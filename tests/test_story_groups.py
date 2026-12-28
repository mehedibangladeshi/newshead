import json

import pytest

from scraper import story_groups
from scraper.story_groups import GroupingError


def article(id, source, **fields):
    return {"id": id, "source": source, "headline": id.upper(), "snippet": "Snippet", **fields}


def test_candidates_use_cosine_cross_source_and_publication_gap():
    articles = [
        article("a", "one", publishedAt="2026-12-20T10:00:00Z"),
        article("b", "one"),
        article("c", "two", publishedAt="2026-12-22T11:00:00+01:00"),
        article("d", "three", publishedAt="2026-12-22T10:00:01Z"),
        article("e", "four"),
    ]
    texts = [story_groups._text(a) for a in articles]

    def embed(queries):
        assert queries == [f"query: {text}" for text in texts]
        return [[1, 0]] * 4 + [[0.81, (1 - 0.81**2)**0.5]]

    assert story_groups.candidate_pairs(articles, texts, embed) == [
        (0, 2), (1, 2), (1, 3), (2, 3),
    ]


def test_long_source_names_use_object_storage(monkeypatch):
    import numpy as np

    array = np.array
    source = "x" * 10_000
    sources = [source, "two", source]

    def checked_array(values, *args, **kwargs):
        result = array(values, *args, **kwargs)
        if isinstance(values, list) and values == sources:
            assert result.dtype == object
        return result

    monkeypatch.setattr(np, "array", checked_array)
    articles = [article(str(i), source) for i, source in enumerate(sources)]
    assert story_groups.candidate_pairs(articles, ["a", "b", "c"], lambda _: [[1, 0]] * 3) == [
        (0, 1), (1, 2),
    ]


def test_top_five_neighbours_are_a_union_not_a_mutual_requirement():
    articles = [article("a", "one")]
    articles += [article(f"b{i}", "two") for i in range(6)]
    articles += [article(f"c{i}", "one") for i in range(5)]
    vectors = [[0.9, (1 - 0.9**2)**0.5]] + [[1, 0]] * 11
    pairs = story_groups.candidate_pairs(articles, [a["headline"] for a in articles],
                                         lambda _: vectors)
    assert [j for i, j in pairs if i == 0] == [1, 2, 3, 4, 5]
    assert (6, 11) in pairs


@pytest.mark.parametrize("limit, value", [("MAX_FEED_BYTES", 1), ("MAX_ARTICLES", 1)])
def test_oversized_feed_file_is_rejected(tmp_path, monkeypatch, limit, value):
    feed = tmp_path / "articles.json"
    feed.write_text(json.dumps({"articles": [article("a", "one"), article("b", "two")]}))
    assert len(story_groups.load_articles(str(feed))) == 2
    monkeypatch.setattr(story_groups, limit, value)
    with pytest.raises(GroupingError, match="too large|too many"):
        story_groups.load_articles(str(feed))


@pytest.fixture
def cli(tmp_path, monkeypatch):
    feed, out, cache = (tmp_path / name for name in ("articles.json", "groups.json", "cache.json"))
    calls = []

    class Embedder:
        def encode(self, texts, **kwargs):
            return [[1, 0]] * len(texts)

    def load_reranker(reranker):
        def score(pairs):
            calls.append((reranker, pairs))
            return [0.9] * len(pairs)

        return score

    monkeypatch.setattr(story_groups, "load_model", Embedder)
    monkeypatch.setattr(story_groups, "load_reranker", load_reranker)

    def run(*args, articles=None):
        if articles is None:
            articles = [article("a", "one"), article("b", "two")]
        feed.write_text(json.dumps({"articles": articles}))
        return story_groups.main([
            "--feed", str(feed), "--out", str(out), "--cache", str(cache), *args,
        ])

    return run, out, cache, calls


def test_same_feed_runs_without_scoring_again(cli, capsys):
    run, out, cache, calls = cli
    assert run("--threshold", "0.7") == 0
    assert calls == [(story_groups.DEFAULT_RERANKER, [("A. Snippet", "B. Snippet")])]
    data = json.loads(out.read_text())
    assert data["groups"] == [["a", "b"]]
    assert data["generatedAt"].endswith("+00:00")
    assert out.stat().st_mode & 0o777 == 0o644
    assert "2 articles, 1 candidate pairs, 0 cached, 1 scored in " in capsys.readouterr().out

    assert run("--threshold", "0.7") == 0
    assert len(calls) == 1
    log = capsys.readouterr().out
    assert "2 articles, 1 candidate pairs, 1 cached, 0 scored in " in log
    assert "1 groups written" in log

    assert run("--threshold", "0.7", articles=[article("b", "two"), article("a", "one")]) == 0
    assert len(calls) == 1
    assert json.loads(out.read_text())["groups"] == [["b", "a"]]


def test_lone_surrogates_are_replaced_before_scoring(cli):
    run, out, _, calls = cli
    articles = [article("a", "one", headline="A\ud800", snippet="খবর\udfff"), article("b", "two")]
    assert run("--threshold", "0.7", articles=articles) == 0
    assert calls[0][1] == [("A?. খবর?", "B. Snippet")]
    assert json.loads(out.read_text())["groups"] == [["a", "b"]]


def test_missing_cache_directory_fails_before_loading_embedder(cli, monkeypatch, capsys):
    run, out, _, calls = cli
    monkeypatch.setattr(story_groups, "load_model", lambda: pytest.fail("unexpected embedding"))
    assert run("--cache", str(out.parent / "missing" / "cache.json")) == 1
    assert "cache directory does not exist" in capsys.readouterr().err
    assert calls == []
    assert not out.exists()


@pytest.mark.parametrize("collision", ["feed", "output"])
def test_cache_collision_is_rejected_before_processing(tmp_path, monkeypatch, capsys, collision):
    feed, out = tmp_path / "articles.json", tmp_path / "groups.json"
    original = json.dumps({"articles": [article("a", "one"), article("b", "two")]})
    feed.write_text(original)
    cache = feed if collision == "feed" else out
    monkeypatch.setattr(story_groups, "load_articles", lambda _: pytest.fail("unexpected feed load"))

    assert story_groups.main(["--feed", str(feed), "--out", str(out), "--cache", str(cache)]) == 1
    assert f"cache and {collision} paths must be different" in capsys.readouterr().err
    assert feed.read_text() == original
    assert not out.exists()


def test_cache_prunes_stale_pairs_and_uses_only_input_texts(cli):
    run, _, cache, calls = cli
    first = [article("a", "one", snippet="x" * 201), article("b", "two")]
    assert run(articles=first) == 0
    old_cache = cache.read_text()
    assert calls[0][1][0][0] == "A. " + "x" * 200
    first[0].update(id="renamed", snippet="x" * 200 + "y")
    assert run(articles=first) == 0
    assert len(calls) == 1
    assert cache.read_text() == old_cache

    third = article("c", "two")
    assert run(articles=[*first, third]) == 0
    assert calls[-1][1] == [("A. " + "x" * 200, "C. Snippet")]
    assert run(articles=[first[0], third]) == 0
    assert len(calls) == 2
    scores, = json.loads(cache.read_text()).values()
    assert len(scores) == 1


def test_reranker_and_revision_invalidate_cache(cli, monkeypatch):
    run, _, cache, calls = cli
    assert run() == 0
    reranker = story_groups.GTE_RERANKER
    assert run("--reranker", reranker) == 0
    assert [name for name, _ in calls] == [story_groups.DEFAULT_RERANKER, reranker]
    revision = story_groups.RERANKERS[reranker]
    assert list(json.loads(cache.read_text())) == [f"{reranker}@{revision}"]
    monkeypatch.setitem(story_groups.RERANKERS, reranker, "other-revision")
    assert run("--reranker", reranker) == 0
    assert len(calls) == 3


@pytest.mark.parametrize("damage", ["missing", "bad json", "bad key", "bad score", "oversized"])
def test_unusable_cache_is_rescored(cli, monkeypatch, damage):
    run, _, cache, calls = cli
    assert run() == 0
    if damage == "missing":
        cache.unlink()
    elif damage == "bad json":
        cache.write_text("{")
    elif damage in {"bad key", "bad score"}:
        data = json.loads(cache.read_text())
        scores, = data.values()
        if damage == "bad key":
            scores["bad-key"] = 0.9
        else:
            scores[next(iter(scores))] = 1.5
        cache.write_text(json.dumps(data))
    else:
        monkeypatch.setattr(story_groups, "MAX_CACHE_BYTES", cache.stat().st_size - 1)
    assert run() == 0
    assert len(calls) == 2


@pytest.mark.parametrize("pairs, values", [
    ([(0, 1), (1, 2)], [0.95, 0.9]),
    ([(0, 1), (1, 2), (0, 2)], [0.95, 0.9, 0.65]),
])
def test_complete_linkage_does_not_chain_pairs(pairs, values):
    articles = [article("a", "one"), article("b", "two"), article("c", "three")]
    assert story_groups._cluster(articles, pairs, values, 0.7) == [[0, 1]]


def test_web_output_limits(monkeypatch):
    monkeypatch.setattr(story_groups, "MAX_GROUPS", 1)
    monkeypatch.setattr(story_groups, "MAX_GROUP_SIZE", 2)
    articles = [article(str(i), str(i)) for i in range(5)]
    pairs = [(0, 1), (0, 2), (1, 2), (3, 4)]
    assert story_groups._cluster(articles, pairs, [0.95] * 4, 0.7) == [[0, 1]]


def test_threshold_changes_groups_without_rescoring(cli):
    run, out, _, calls = cli
    assert run() == 0
    assert run("--threshold", "0.95") == 0
    assert len(calls) == 1
    assert json.loads(out.read_text())["groups"] == []


def test_empty_candidates_write_empty_groups_without_scoring(cli):
    run, out, _, calls = cli
    assert run(articles=[article("a", "one"), article("b", "one")]) == 0
    assert calls == []
    assert json.loads(out.read_text())["groups"] == []


def test_invalid_score_does_not_replace_output_or_write_cache(cli, monkeypatch):
    run, out, cache, _ = cli
    monkeypatch.setattr(story_groups, "load_reranker", lambda _: lambda pairs: [float("nan")])
    out.write_text("previous")
    assert run() == 1
    assert out.read_text() == "previous"
    assert not cache.exists()


def test_invalid_cli_options_write_no_output(cli):
    run, out, cache, calls = cli
    with pytest.raises(SystemExit) as error:
        run("--reranker", "unexpected/model")
    assert error.value.code == 2
    assert run("--threshold", "nan") == 1
    assert run("--cache", str(out)) == 1
    assert calls == []
    assert not out.exists()
    assert not cache.exists()
