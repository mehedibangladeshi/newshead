"""Group reports of the same event using local embeddings and pair scores."""
import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

MODEL_ID = "intfloat/multilingual-e5-small"
MODEL_REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3"
DEFAULT_RERANKER = "BAAI/bge-reranker-v2-m3"
GTE_RERANKER = "Alibaba-NLP/gte-multilingual-reranker-base"
RERANKERS = {
    DEFAULT_RERANKER: "953dc6f6f85a1b2dbfca4c34a2796e7dde08d41e",
    GTE_RERANKER: "9ba3cad4568fc0c9299265c963d1eb11df23840d",
}
DEFAULT_THRESHOLD = 0.7
MIN_COSINE = 0.82
MAX_NEIGHBOURS = 5
MAX_PUBLISHED_GAP = timedelta(hours=48)
USER_AGENT = "newshead-story-groups/1.0"

READ_TIMEOUT = 180  # seconds without any bytes
DEADLINE = 600  # seconds for a whole response
MAX_FEED_BYTES = 20_000_000
MAX_ARTICLES = 5000  # clustering memory grows with the square of this
MAX_CACHE_BYTES = 5_000_000  # fits MAX_ARTICLES * MAX_NEIGHBOURS scores
PAIR_KEY = re.compile(r"[0-9a-f]{64}:[0-9a-f]{64}")
MAX_GROUPS = 2000  # match web/feed.js
MAX_GROUP_SIZE = 50


class GroupingError(Exception):
    """A failure whose message is safe to print."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Turn redirects into errors."""

    def redirect_request(self, *args, **kwargs):
        return None


def _fetch(request, max_bytes, what):
    deadline = time.monotonic() + DEADLINE
    body = bytearray()
    try:
        opener = urllib.request.build_opener(_NoRedirect)
        with opener.open(request, timeout=READ_TIMEOUT) as response:
            # read1 returns after one socket read, so the deadline is checked
            # even when the server trickles bytes.
            while chunk := response.read1(65536):
                body += chunk
                if len(body) > max_bytes:
                    raise GroupingError(f"{what} response is too large")
                if time.monotonic() > deadline:
                    raise GroupingError(f"{what} request passed its deadline")
    except GroupingError:
        raise
    except urllib.error.HTTPError as error:
        raise GroupingError(f"{what} request failed: HTTP {error.code}") from None
    except Exception as error:
        raise GroupingError(f"{what} request failed: {type(error).__name__}") from None
    return bytes(body)


def load_articles(feed):
    if feed.startswith("https://"):
        request = urllib.request.Request(feed, headers={"User-Agent": USER_AGENT})
        raw = _fetch(request, MAX_FEED_BYTES, "feed")
    elif "://" in feed:
        raise GroupingError("feed must be an https URL or a file path")
    else:
        try:
            with open(feed, "rb") as file:
                raw = file.read(MAX_FEED_BYTES + 1)
        except OSError as error:
            raise GroupingError(f"cannot read feed: {type(error).__name__}") from None
        if len(raw) > MAX_FEED_BYTES:
            raise GroupingError("feed file is too large")
    try:
        items = json.loads(raw)["articles"]
    except (ValueError, KeyError, TypeError, RecursionError):
        items = None
    if not isinstance(items, list):
        raise GroupingError("feed is not valid articles JSON")
    if len(items) > MAX_ARTICLES:
        raise GroupingError("feed has too many articles")

    articles = {}
    for item in items:
        if isinstance(item, dict) and all(
            isinstance(item.get(key), str) and item[key].strip()
            for key in ("id", "source", "headline")
        ):
            articles.setdefault(item["id"], item)
    return list(articles.values())


def _text(article):
    snippet = article.get("snippet")
    snippet = snippet[:200] if isinstance(snippet, str) else ""
    return f"{article['headline']}. {snippet}".encode("utf-8", errors="replace").decode("utf-8")


def load_model():
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(MODEL_ID, revision=MODEL_REVISION, device="cpu",
                               trust_remote_code=False)


def embed(texts):
    return load_model().encode(texts, normalize_embeddings=True, show_progress_bar=False)


def load_reranker(reranker=DEFAULT_RERANKER):
    """Load a pinned model and return its batched scoring function."""
    from sentence_transformers import CrossEncoder
    from torch import nn

    # Route the legacy "new" checkpoint to Transformers' native GTE class,
    # whose weight conversion handles the old parameter names and layout.
    native_config = {"model_type": "gte"} if reranker == GTE_RERANKER else None
    model = CrossEncoder(
        reranker, revision=RERANKERS[reranker], trust_remote_code=False,
        device="cpu", max_length=256, activation_fn=nn.Sigmoid(),
        config_kwargs=native_config, processor_kwargs=native_config,
    )
    return lambda pairs: model.predict(pairs, batch_size=16, show_progress_bar=False)


def score_pairs(pairs, reranker):
    return load_reranker(reranker)(pairs)


def _published(article):
    try:
        stamp = datetime.fromisoformat(article.get("publishedAt"))
    except (TypeError, ValueError):
        return None
    return stamp if stamp.tzinfo else stamp.replace(tzinfo=timezone.utc)


def candidate_pairs(articles, texts, embed=embed):
    """Return the union of each article's top cross-source neighbours."""
    if len({article["source"] for article in articles}) < 2:
        return []
    import numpy as np

    vectors = np.asarray(embed([f"query: {text}" for text in texts]))
    similarities = vectors @ vectors.T
    sources = np.array([article["source"] for article in articles], dtype=object)
    dates = [_published(article) for article in articles]
    pairs = set()
    for i, similarities_i in enumerate(similarities):
        eligible = np.flatnonzero((sources != sources[i]) & (similarities_i >= MIN_COSINE))
        best = np.argsort(-similarities_i[eligible], kind="stable")[:MAX_NEIGHBOURS]
        for j in map(int, eligible[best]):
            if dates[i] and dates[j] and abs(dates[i] - dates[j]) > MAX_PUBLISHED_GAP:
                continue
            pairs.add((min(i, j), max(i, j)))
    return sorted(pairs)


def _valid_score(score):
    return type(score) in (int, float) and 0 <= score <= 1


def _load_cache(path, namespace):
    if path is None:
        return {}
    try:
        with open(path, "rb") as file:
            raw = file.read(MAX_CACHE_BYTES + 1)
        if len(raw) > MAX_CACHE_BYTES:
            return {}
        scores = json.loads(raw)[namespace]
        if not isinstance(scores, dict) or not all(
            PAIR_KEY.fullmatch(key) and _valid_score(score) for key, score in scores.items()
        ):
            return {}
        return scores
    except (OSError, ValueError, KeyError, TypeError, RecursionError):
        return {}


def _pair_scores(texts, pairs, cached, score, reranker):
    hashes = [hashlib.sha256(text.encode()).hexdigest() for text in texts]
    keys, missing_keys, missing_texts = [], [], []
    for i, j in pairs:
        # Match the cache's unordered key with deterministic model input order.
        first, second = sorted((i, j), key=texts.__getitem__)
        key = f"{hashes[first]}:{hashes[second]}"
        keys.append(key)
        if key not in cached:
            missing_keys.append(key)
            missing_texts.append((texts[first], texts[second]))

    new_scores = {}
    if missing_keys:
        scores = [float(value) for value in score(missing_texts, reranker)]
        if len(scores) != len(missing_keys) or not all(map(_valid_score, scores)):
            raise GroupingError("reranker returned invalid pair scores")
        new_scores = dict(zip(missing_keys, scores))
    return ({key: cached[key] if key in cached else new_scores[key] for key in keys},
            keys, len(missing_keys))


def _cluster(articles, pairs, scores, threshold):
    if not pairs:
        return []
    import numpy as np
    from sklearn.cluster import AgglomerativeClustering

    distances = np.ones((len(articles), len(articles)))
    np.fill_diagonal(distances, 0)
    for (i, j), score in zip(pairs, scores):
        distances[i, j] = distances[j, i] = 1 - score
    labels = AgglomerativeClustering(
        n_clusters=None, metric="precomputed", linkage="complete",
        distance_threshold=1 - threshold,
    ).fit_predict(distances)
    clusters = {}
    for index, label in enumerate(labels):
        group = clusters.setdefault(label, [])
        if len(group) < MAX_GROUP_SIZE:
            group.append(index)
    return [group for group in clusters.values()
            if len({articles[i]["source"] for i in group}) >= 2][:MAX_GROUPS]


def write_atomic(path, data):
    directory = os.path.dirname(os.path.abspath(path))
    fd, temp_path = tempfile.mkstemp(dir=directory, prefix=".groups-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(data, file)
        # mkstemp makes the file 0600; the container writes it as root and the
        # workflow's non-root user has to read it.
        os.chmod(temp_path, 0o644)
        os.replace(temp_path, path)
    except BaseException:
        os.unlink(temp_path)
        raise


def _same_path(first, second):
    if os.path.realpath(first) == os.path.realpath(second):
        return True
    try:
        return os.path.samefile(first, second)
    except OSError:
        return False


def run(feed, out, embed=embed, score=score_pairs, *, cache=None,
        reranker=DEFAULT_RERANKER, threshold=DEFAULT_THRESHOLD):
    if reranker not in RERANKERS:
        raise GroupingError("unsupported reranker")
    if not 0 <= threshold <= 1:
        raise GroupingError("threshold must be within 0..1")
    if not os.path.isdir(os.path.dirname(os.path.abspath(out))):
        raise GroupingError("output directory does not exist")
    if cache is not None:
        if not os.path.isdir(os.path.dirname(os.path.abspath(cache))):
            raise GroupingError("cache directory does not exist")
        if _same_path(cache, out):
            raise GroupingError("cache and output paths must be different")
        if "://" not in feed and _same_path(cache, feed):
            raise GroupingError("cache and feed paths must be different")

    start = time.monotonic()
    articles = load_articles(feed)
    texts = [_text(article) for article in articles]
    pairs = candidate_pairs(articles, texts, embed)
    namespace = f"{reranker}@{RERANKERS[reranker]}"
    cached = _load_cache(cache, namespace)
    scores, keys, scored = _pair_scores(texts, pairs, cached, score, reranker)
    print(f"{len(articles)} articles, {len(pairs)} candidate pairs, "
          f"{len(pairs) - scored} cached, {scored} scored in {time.monotonic() - start:.1f}s",
          flush=True)
    groups = _cluster(articles, pairs, (scores[key] for key in keys), threshold)
    if cache is not None:
        write_atomic(cache, {namespace: scores})
    write_atomic(out, {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "groups": [[articles[i]["id"] for i in group] for group in groups],
    })
    print(f"{len(groups)} groups written")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Group reports of the same event.")
    parser.add_argument("--feed", required=True, help="https URL or path of articles.json")
    parser.add_argument("--out", required=True, help="path of the groups.json to write")
    parser.add_argument("--cache", help="path of the pair score cache to read and write")
    parser.add_argument("--reranker", choices=RERANKERS, default=DEFAULT_RERANKER)
    parser.add_argument("--threshold", type=float, default=DEFAULT_THRESHOLD)
    args = parser.parse_args(argv)
    try:
        run(args.feed, args.out, cache=args.cache, reranker=args.reranker,
            threshold=args.threshold)
    except GroupingError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    except Exception as error:
        # Unexpected messages may quote untrusted text.
        print(f"error: unexpected {type(error).__name__}", file=sys.stderr)
        return 1
    return 0
