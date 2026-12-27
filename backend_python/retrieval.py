"""Persistent SQLite hybrid retrieval with RRF, local vector indexing, query rewriting,
passage-level citations, and optional local neural embeddings.

Zero external dependencies: uses only the Python standard library (struct + sqlite3 + math).
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import sqlite3
import struct
import threading
import time
import urllib.request
from collections import Counter
from typing import Any

if __package__:
    from .knowledge_base import DISCLAIMER, KNOWLEDGE_BASE, policy_code
else:
    from knowledge_base import DISCLAIMER, KNOWLEDGE_BASE, policy_code

STOP = set(
    "a an and are about at be bill bills can did do does for from had has have "
    "how i in is it its me my of on or please show tell that the this those "
    "these to was were what when where which who why will with would you your".split()
)

# Expanded billing concept taxonomy for sparse semantic matching without a model download.
CONCEPTS = {
    group.split()[0]: set(group.split())
    for group in (
        "electricity electric energy power kwh kva kw utility meter tariff slab discom",
        "fuel fac fca fppca surcharge adjustment",
        "mobile cellular cellphone phone telecom postpaid prepaid sim sms voice airtime",
        "roaming international overage cdr call",
        "internet wifi broadband fiber fibre router modem ont fup mbps gbps",
        "medical healthcare hospital clinic doctor consultation patient inpatient outpatient",
        "lab laboratory diagnostic diagnostics blood test radiology scan",
        "insurance tpa copay deductible reimbursement claim eob coverage cashless",
        "duplicate duplicates twice double doubled repeated repeating redundant unbundled unbundling",
        "anomaly anomalies unusual suspicious disputable dispute flagged findings error mistake incorrect",
        "tax taxes gst cgst igst sgst vat duty duties levy levies cess excise",
        "fee fees surcharge surcharges penalty penalties convenience processing",
        "late overdue delayed delinquent grace",
        "credit credits refund refunds discount rebate cashback waiver reversal adjustment",
        "subscription subscriptions recurring monthly membership rental vas addon bundle streaming",
        "due deadline payable maturity",
        "total spending spend spent expenditure cost amount summary highest largest",
        "usage consumption consumed units reading estimated",
        "compare comparison changed change higher lower increased decreased spike jump cycle previous prior month",
        "policy policies rule rules right rights escalation ombudsman nodal complaint sla",
        "reconcile reconciliation mismatch sum subtotal balance arrears",
        "install installation activation setup deposit equipment hardware",
    )
}

VECTOR_DIM = 384
LOCAL_VECTOR_MODEL = "local-hybrid-ngram-v2"
RRF_K = 20


def concepts(text: str) -> set[str]:
    words = set(re.findall(r"[a-z0-9]+", text.lower()))
    return {key for key, synonyms in CONCEPTS.items() if words & synonyms}


def _pack_vec(vec: list[float]) -> bytes:
    return struct.pack(f"<{len(vec)}f", *vec)


def _unpack_vec(blob: bytes | None) -> list[float] | None:
    if not blob or len(blob) % 4 != 0:
        return None
    count = len(blob) // 4
    return list(struct.unpack(f"<{count}f", blob))


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def _normalize(vec: list[float]) -> list[float]:
    length = math.hypot(*vec)
    if not length or not math.isfinite(length):
        return [0.0] * len(vec)
    return [v / length for v in vec]


def local_embed(text: str) -> list[float]:
    """Deterministic zero-dependency vector combining concept IDs, word stems, and char n-grams."""
    vec = [0.0] * VECTOR_DIM
    lowered = text.lower()[:4000]
    tokens = [t for t in re.findall(r"[a-z0-9]+", lowered) if t not in STOP and len(t) >= 2]
    if not tokens:
        return vec
    # 1. Exact tokens + light suffix stemming (boosted).
    for token in tokens:
        stem = re.sub(r"(ing|ed|es|s|tion|ment)$", "", token) if len(token) > 4 else token
        for form, weight in ((token, 1.8), (stem, 1.2)):
            digest = hashlib.blake2b(form.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "little") % VECTOR_DIM
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign * weight
    # 2. Concept buckets give cross-synonym alignment even without neural embeddings.
    for key in concepts(lowered):
        digest = hashlib.blake2b(f"c:{key}".encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % VECTOR_DIM
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * 2.4
    # 3. Character 3- and 4-grams absorb minor OCR typos & morphological variants.
    seen_grams: Counter[str] = Counter()
    for token in tokens[:180]:
        padded = f"<{token}>"
        if len(token) >= 4:
            for n in (3, 4):
                for i in range(len(padded) - n + 1):
                    seen_grams[padded[i : i + n]] += 1
    for gram, count in list(seen_grams.items())[:250]:
        digest = hashlib.blake2b(f"g:{gram}".encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % VECTOR_DIM
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * (0.32 * min(3, count))
    return _normalize(vec)


def _content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:24]


def chunks(bill: dict[str, Any]):
    yield "overview", (
        f"Provider: {bill.get('provider') or 'Unknown'}; type: {bill.get('billType')}; "
        f"currency: {bill.get('currency')}; total: {bill.get('totalAmount')}; "
        f"billing period: {bill.get('billingPeriodStart')} to {bill.get('billingPeriodEnd')}; "
        f"due date: {bill.get('dueDate')}; file: {bill.get('originalFilename')}"
    )
    yield "charges", "\n".join(
        f"{c.get('description')} | amount {c.get('amount')} {bill.get('currency') or ''} | "
        f"category {c.get('category')} | {c.get('explanation') or ''}"
        for c in bill.get("charges", [])
    )
    yield "findings", "\n".join(
        f"{bill.get('provider') or 'Unknown'} {bill.get('billType') or ''} | {a.get('title')} | {a.get('severity')} | "
        f"{a.get('description')} | evidence: {a.get('evidence')} | recommendation: {a.get('recommendation')}"
        for a in bill.get("anomalies", [])
    )
    yield "statement", bill.get("extractedText") or ""


def passages_with_spans(text: str) -> list[dict[str, Any]]:
    """Split text into <=1400-char line-aware chunks preserving 1-based page and line spans."""
    if not text:
        return []
    result: list[dict[str, Any]] = []
    start = 0
    while start < len(text):
        end = min(start + 1400, len(text))
        if end < len(text):
            boundary = text.rfind("\n", start + 700, end)
            if boundary != -1:
                end = boundary + 1
        content = text[start:end]
        prefix = text[:start]
        page = prefix.count("\f") + 1
        line_start = prefix.count("\n") + 1
        line_end = line_start + max(0, content.rstrip("\n").count("\n"))
        result.append({
            "content": content,
            "page": page,
            "lineStart": line_start,
            "lineEnd": line_end,
        })
        start = end if text[end - 1] == "\n" or end == len(text) else end - 100
    return result


def passages(text: str):
    for item in passages_with_spans(text):
        yield item["content"]


def best_snippet(content: str, query: str, max_chars: int = 220) -> str:
    """Return the most relevant line(s) from a chunk for passage-level citations."""
    lines = [line.strip() for line in content.splitlines() if line.strip()]
    if not lines:
        return content.strip()[:max_chars]
    q_terms = set(re.findall(r"[a-z0-9]+", query.lower())) - STOP
    q_concepts = concepts(query)
    best_line = lines[0]
    best_score = -1.0
    for line in lines:
        tokens = set(re.findall(r"[a-z0-9]+", line.lower()))
        lexical = len(q_terms & tokens)
        semantic = len(q_concepts & concepts(line)) * 1.4
        has_amount = 0.25 if re.search(r"\d+(?:\.\d{1,2})?", line) else 0.0
        score = lexical + semantic + has_amount
        if score > best_score:
            best_score = score
            best_line = line
    return best_line if len(best_line) <= max_chars else best_line[: max_chars - 1].rstrip() + "…"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


LOCAL_HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def _embed_batch_remote(inputs: list[str], model: str, port: int, deadline: float) -> list[list[float]] | None:
    """Call local loopback OpenAI-compatible embeddings endpoint with strict bounds."""
    if not model or not inputs or not 1 <= port <= 65535:
        return None
    url = f"http://127.0.0.1:{port}/v1/embeddings"
    vectors: list[list[float]] = []
    try:
        for start in range(0, len(inputs), 32):
            batch = inputs[start : start + 32]
            request = urllib.request.Request(
                url,
                data=json.dumps({"model": model, "input": batch}).encode(),
                headers={"Content-Type": "application/json"},
            )
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return None
            with LOCAL_HTTP.open(request, timeout=remaining) as response:
                rows = sorted(json.loads(response.read(8_000_000))["data"], key=lambda row: row["index"])
            if [row["index"] for row in rows] != list(range(len(batch))):
                return None
            for row in rows:
                vector = row["embedding"]
                if not isinstance(vector, list) or not vector or (vectors and len(vector) != len(vectors[0])):
                    return None
                length = math.hypot(*vector)
                if not length or not math.isfinite(length):
                    return None
                vectors.append([float(v) / length for v in vector])
        return vectors
    except (OSError, ValueError, TypeError, KeyError, OverflowError):
        return None


def dense_scores(inputs: list[str]) -> list[float] | None:
    """Optional local model. Fall back atomically on timeout or invalid output."""
    model = os.getenv("LOCAL_EMBEDDING_MODEL", "").strip()
    if not model or len(inputs) > 257:
        return None
    try:
        port = int(os.getenv("LOCAL_EMBEDDING_PORT", "11434"))
    except ValueError:
        return None
    vectors = _embed_batch_remote(inputs, model, port, time.monotonic() + 5)
    if not vectors or len(vectors) != len(inputs):
        return None
    return [_dot(vectors[0], vec) for vec in vectors[1:]]


class VectorIndex:
    """Persistent SQLite chunk and embedding store scoped by owner + knowledge base."""

    def __init__(self, db: sqlite3.Connection, lock: threading.RLock):
        self.db = db
        self.lock = lock
        with self.lock:
            self.db.executescript(
                """
                CREATE TABLE IF NOT EXISTS rag_chunks(
                    id TEXT PRIMARY KEY,
                    scope TEXT NOT NULL,
                    owner TEXT,
                    bill_id TEXT,
                    kind TEXT NOT NULL,
                    chunk_index INTEGER NOT NULL,
                    page INTEGER NOT NULL DEFAULT 1,
                    line_start INTEGER NOT NULL DEFAULT 1,
                    line_end INTEGER NOT NULL DEFAULT 1,
                    content TEXT NOT NULL,
                    content_hash TEXT NOT NULL,
                    local_vec BLOB,
                    dense_vec BLOB,
                    dense_model TEXT,
                    metadata TEXT,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS rag_chunks_scope_owner ON rag_chunks(scope, owner);
                CREATE INDEX IF NOT EXISTS rag_chunks_bill ON rag_chunks(bill_id);
                """
            )
            self.db.commit()
        self.sync_knowledge()

    def _now(self) -> str:
        return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    def sync_knowledge(self) -> None:
        """Index the shared read-only domain policy knowledge base incrementally."""
        model = os.getenv("LOCAL_EMBEDDING_MODEL", "").strip()
        try:
            port = int(os.getenv("LOCAL_EMBEDDING_PORT", "11434"))
        except ValueError:
            port = 11434
        keep_ids = set()
        pending_dense: list[tuple[str, str]] = []
        with self.lock:
            existing = {
                row[0]: (row[1], row[2], row[3])
                for row in self.db.execute(
                    "SELECT id, content_hash, dense_vec, dense_model FROM rag_chunks WHERE scope='knowledge'"
                ).fetchall()
            }
            for entry in KNOWLEDGE_BASE:
                chunk_id = policy_code(entry["id"])
                keep_ids.add(chunk_id)
                indexed_text = f"{entry['topic']}\n{entry['content']}\nKeywords: {entry['keywords']}"
                digest = _content_hash(indexed_text)
                prev = existing.get(chunk_id)
                if not prev or prev[0] != digest:
                    vec_blob = _pack_vec(local_embed(indexed_text))
                    meta = json.dumps({
                        "entryId": entry["id"],
                        "billType": entry["billType"],
                        "topic": entry["topic"],
                        "jurisdiction": entry["jurisdiction"],
                        "source": entry["source"],
                        "disclaimer": DISCLAIMER,
                    })
                    self.db.execute(
                        """INSERT OR REPLACE INTO rag_chunks(
                            id, scope, owner, bill_id, kind, chunk_index, page, line_start, line_end,
                            content, content_hash, local_vec, dense_vec, dense_model, metadata, updated_at
                        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                        (
                            chunk_id, "knowledge", None, None, entry["billType"], 0, 1, 1, 1,
                            entry["content"], digest, vec_blob, None, None, meta, self._now(),
                        ),
                    )
                    if model:
                        pending_dense.append((chunk_id, indexed_text))
                elif model and (not prev[1] or prev[2] != model):
                    pending_dense.append((chunk_id, indexed_text))
            stale = set(existing) - keep_ids
            for chunk_id in stale:
                self.db.execute("DELETE FROM rag_chunks WHERE id=?", (chunk_id,))
            self.db.commit()

        if model and pending_dense:
            vectors = _embed_batch_remote(
                [text for _, text in pending_dense], model, port, time.monotonic() + 8
            )
            if vectors and len(vectors) == len(pending_dense):
                with self.lock:
                    for (chunk_id, _), vec in zip(pending_dense, vectors):
                        self.db.execute(
                            "UPDATE rag_chunks SET dense_vec=?, dense_model=? WHERE id=?",
                            (_pack_vec(vec), model, chunk_id),
                        )
                    self.db.commit()

    def index_bill(self, bill: dict[str, Any]) -> int:
        """Upsert all chunks and local vectors for a bill; compute neural embeddings only for changes."""
        bill_id = bill["id"]
        owner = bill["userId"]
        model = os.getenv("LOCAL_EMBEDDING_MODEL", "").strip()
        try:
            port = int(os.getenv("LOCAL_EMBEDDING_PORT", "11434"))
        except ValueError:
            port = 11434
        keep_ids: set[str] = set()
        pending_dense: list[tuple[str, str]] = []
        rows_to_upsert: list[tuple[Any, ...]] = []
        with self.lock:
            existing = {
                row[0]: (row[1], row[2], row[3])
                for row in self.db.execute(
                    "SELECT id, content_hash, dense_vec, dense_model FROM rag_chunks WHERE scope='bill' AND bill_id=?",
                    (bill_id,),
                ).fetchall()
            }
            for kind, raw_text in chunks(bill):
                for idx, span in enumerate(passages_with_spans(raw_text)):
                    chunk_id = f"{bill_id}:{kind}" + (f":{idx}" if idx else "")
                    keep_ids.add(chunk_id)
                    content = span["content"]
                    digest = _content_hash(content)
                    prev = existing.get(chunk_id)
                    if not prev or prev[0] != digest:
                        meta = json.dumps({
                            "provider": bill.get("provider"),
                            "billType": bill.get("billType"),
                            "periodEnd": bill.get("billingPeriodEnd"),
                            "demo": bool(bill.get("demo")),
                        })
                        rows_to_upsert.append((
                            chunk_id, "bill", owner, bill_id, kind, idx,
                            span["page"], span["lineStart"], span["lineEnd"],
                            content, digest, _pack_vec(local_embed(content)),
                            None, None, meta, self._now(),
                        ))
                        if model:
                            pending_dense.append((chunk_id, content))
                    elif model and (not prev[1] or prev[2] != model):
                        pending_dense.append((chunk_id, content))
            for row in rows_to_upsert:
                self.db.execute(
                    """INSERT OR REPLACE INTO rag_chunks(
                        id, scope, owner, bill_id, kind, chunk_index, page, line_start, line_end,
                        content, content_hash, local_vec, dense_vec, dense_model, metadata, updated_at
                    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    row,
                )
            for chunk_id in set(existing) - keep_ids:
                self.db.execute("DELETE FROM rag_chunks WHERE id=?", (chunk_id,))
            self.db.commit()

        if model and pending_dense:
            vectors = _embed_batch_remote(
                [text for _, text in pending_dense], model, port, time.monotonic() + 8
            )
            if vectors and len(vectors) == len(pending_dense):
                with self.lock:
                    for (chunk_id, _), vec in zip(pending_dense, vectors):
                        self.db.execute(
                            "UPDATE rag_chunks SET dense_vec=?, dense_model=? WHERE id=?",
                            (_pack_vec(vec), model, chunk_id),
                        )
                    self.db.commit()
        return len(keep_ids)

    def remove_bill(self, bill_id: str) -> None:
        with self.lock:
            self.db.execute("DELETE FROM rag_chunks WHERE scope='bill' AND bill_id=?", (bill_id,))
            self.db.commit()

    def remove_owner(self, owner: str) -> None:
        with self.lock:
            self.db.execute("DELETE FROM rag_chunks WHERE scope='bill' AND owner=?", (owner,))
            self.db.commit()

    def load_bill_vectors(self, bill_ids: list[str], model: str) -> dict[str, tuple[list[float] | None, list[float] | None]]:
        if not bill_ids:
            return {}
        placeholders = ",".join("?" for _ in bill_ids)
        with self.lock:
            rows = self.db.execute(
                f"SELECT id, local_vec, dense_vec, dense_model FROM rag_chunks WHERE scope='bill' AND bill_id IN ({placeholders})",
                bill_ids,
            ).fetchall()
        result: dict[str, tuple[list[float] | None, list[float] | None]] = {}
        for row in rows:
            dense = _unpack_vec(row[2]) if model and row[3] == model else None
            result[row[0]] = (_unpack_vec(row[1]), dense)
        return result

    def load_knowledge(self, bill_type: str | None = None) -> list[dict[str, Any]]:
        model = os.getenv("LOCAL_EMBEDDING_MODEL", "").strip()
        with self.lock:
            rows = self.db.execute(
                "SELECT id, kind, content, local_vec, dense_vec, dense_model, metadata FROM rag_chunks WHERE scope='knowledge'"
            ).fetchall()
        kind_filter = (bill_type or "").strip().lower()
        docs = []
        for row in rows:
            meta = json.loads(row[6] or "{}")
            if kind_filter and kind_filter != "all" and row[1] not in {kind_filter, "other"}:
                continue
            docs.append({
                "id": row[0],
                "billType": row[1],
                "content": row[2],
                "localVec": _unpack_vec(row[3]),
                "denseVec": _unpack_vec(row[4]) if model and row[5] == model else None,
                **meta,
            })
        return docs

    def stats(self, owner: str | None = None) -> dict[str, Any]:
        with self.lock:
            knowledge_count = self.db.execute("SELECT COUNT(*) FROM rag_chunks WHERE scope='knowledge'").fetchone()[0]
            if owner:
                bill_chunks = self.db.execute(
                    "SELECT COUNT(*) FROM rag_chunks WHERE scope='bill' AND owner=?", (owner,)
                ).fetchone()[0]
                dense_chunks = self.db.execute(
                    "SELECT COUNT(*) FROM rag_chunks WHERE scope='bill' AND owner=? AND dense_vec IS NOT NULL", (owner,)
                ).fetchone()[0]
            else:
                bill_chunks = self.db.execute("SELECT COUNT(*) FROM rag_chunks WHERE scope='bill'").fetchone()[0]
                dense_chunks = self.db.execute(
                    "SELECT COUNT(*) FROM rag_chunks WHERE scope='bill' AND dense_vec IS NOT NULL"
                ).fetchone()[0]
        return {
            "vectorModel": LOCAL_VECTOR_MODEL,
            "denseModel": os.getenv("LOCAL_EMBEDDING_MODEL", "").strip() or None,
            "knowledgeChunks": knowledge_count,
            "billChunks": bill_chunks,
            "denseIndexedChunks": dense_chunks,
        }


def rewrite_query(
    question: str,
    history: list[dict[str, Any]] | None = None,
    bills: list[dict[str, Any]] | None = None,
    focus: dict[str, Any] | None = None,
) -> tuple[str, bool]:
    """Resolve conversational pronouns/follow-ups into a standalone retrieval query."""
    cleaned = question.strip()[:2000]
    if not cleaned:
        return "", False
    pronoun_re = re.compile(
        r"\b(it|its|this|that|those|these|them|same|above|previous|earlier|again|"
        r"there|what about|how about|why did|and the|also|more detail|elaborate|dispute it)\b",
        re.I,
    )
    needs_rewrite = bool(pronoun_re.search(cleaned)) or len(cleaned.split()) <= 4
    hints: list[str] = []
    if focus:
        if focus.get("provider"):
            hints.append(str(focus["provider"]))
        if focus.get("billType") and focus["billType"] != "other":
            hints.append(str(focus["billType"]))
    if history and needs_rewrite:
        recent_text = " ".join(
            str(turn.get("content", "")) for turn in history[-4:] if isinstance(turn, dict)
        )
        recent_lower = recent_text.lower()
        # Extract known providers and bill types mentioned in recent turns.
        for bill in bills or []:
            provider = (bill.get("provider") or "").strip()
            if provider and provider.lower() in recent_lower and provider not in hints:
                hints.append(provider)
            period = bill.get("billingPeriodEnd") or ""
            if period and period in recent_text and period not in hints:
                hints.append(period)
        recent_concepts = concepts(recent_text)
        for kind in ("electricity", "mobile", "internet", "medical"):
            if kind in recent_concepts and kind not in hints:
                hints.append(kind)
        for topic_term in ("duplicate", "tax", "fee", "credit", "fuel", "roaming", "router", "late"):
            if topic_term in recent_concepts and topic_term not in hints:
                hints.append(topic_term)
        # Also pull capitalized entity phrases or specific billing labels from the last user turn.
        last_user = next(
            (str(t.get("content", "")) for t in reversed(history[-4:]) if isinstance(t, dict) and t.get("role") == "user"),
            "",
        )
        for token in re.findall(r"\b[A-Za-z][A-Za-z0-9]{3,}\b", last_user):
            low = token.lower()
            if low not in STOP and low not in cleaned.lower() and low not in {"bill", "bills", "what", "much", "show", "tell", "about", "explain"}:
                if low not in [h.lower() for h in hints] and len(hints) < 6:
                    hints.append(token)
    if not hints:
        return cleaned, False
    # Only append hints not already present in the user's question.
    missing = [h for h in hints if h.lower() not in cleaned.lower()]
    if not missing:
        return cleaned, False
    rewritten = f"{cleaned} ({' '.join(missing[:5])})"
    return rewritten, True


def _rrf_fuse(rankings: list[list[int]], weights: list[float]) -> dict[int, float]:
    """Reciprocal Rank Fusion (k=60) over multiple ordered doc-index lists."""
    fused: dict[int, float] = {}
    for ranked, weight in zip(rankings, weights):
        for rank, doc_idx in enumerate(ranked):
            fused[doc_idx] = fused.get(doc_idx, 0.0) + weight / (RRF_K + rank + 1)
    return fused


def _kind_alignment_boost(kind: str, intent: set[str], lower_query: str) -> float:
    boost = 0.0
    if kind == "findings" and (intent & {"duplicate", "anomaly"} or "disput" in lower_query):
        boost += 0.004
    elif kind == "charges" and (intent & {"fee", "tax", "credit", "subscription", "usage", "fuel", "roaming"}):
        boost += 0.003
    elif kind == "overview" and (intent & {"total", "due", "compare"}):
        boost += 0.0025
    elif kind == "statement" and ("raw" in lower_query or "line" in lower_query or "exact" in lower_query or "text" in lower_query):
        boost += 0.003
    return boost


def _char_trigrams(word: str) -> set[str]:
    padded = f"<{word}>"
    return {padded[i : i + 3] for i in range(len(padded) - 2)}


def _fuzzy_expand_terms(raw_terms: set[str], vocab: set[str]) -> set[str]:
    """Repair minor OCR/typing errors (e.g., 'internatonal' -> 'international') against corpus vocab."""
    expanded = set(raw_terms)
    missing = [t for t in raw_terms if t not in vocab and len(t) >= 5 and t.isalpha()]
    if not missing or not vocab:
        return expanded
    candidates = [w for w in vocab if w.isalpha() and len(w) >= 4]
    for term in missing:
        t_grams = _char_trigrams(term)
        best_word = None
        best_sim = 0.0
        for word in candidates:
            if abs(len(word) - len(term)) > 2 or word[0] != term[0]:
                continue
            w_grams = _char_trigrams(word)
            union = len(t_grams | w_grams)
            if not union:
                continue
            sim = len(t_grams & w_grams) / union
            if sim >= 0.50 and sim > best_sim:
                best_sim = sim
                best_word = word
        if best_word:
            expanded.add(best_word)
    return expanded


def retrieve(
    bills: list[dict[str, Any]],
    query: str,
    limit: int = 8,
    *,
    vector_index: VectorIndex | None = None,
    use_rrf: bool = True,
    bm25_only: bool = False,
) -> list[dict[str, Any]]:
    """Hybrid persistent RRF retrieval returning passage-level bill citations."""
    query = query.strip()[:2000]
    if not query:
        return []
    lower_query = query.lower()
    raw_terms = set(re.findall(r"\w+", lower_query)) - STOP
    if not raw_terms:
        return []
    docs: list[dict[str, Any]] = []
    vocab: set[str] = set()
    raw_doc_tokens: list[list[str]] = []
    for bill in bills:
        for kind, text in chunks(bill):
            for index, span in enumerate(passages_with_spans(text)):
                content = span["content"]
                tokens = re.findall(r"\w+", content.lower())
                if not tokens:
                    continue
                vocab.update(tokens)
                raw_doc_tokens.append(tokens)
                chunk_id = f"{bill['id']}:{kind}" + (f":{index}" if index else "")
                docs.append({
                    "id": chunk_id,
                    "bill": bill,
                    "kind": kind,
                    "index": index,
                    "page": span["page"],
                    "lineStart": span["lineStart"],
                    "lineEnd": span["lineEnd"],
                    "content": content,
                    "counts": Counter(),
                    "length": len(tokens),
                })
    if not docs:
        return []

    search_terms = raw_terms if bm25_only else _fuzzy_expand_terms(raw_terms, vocab)
    frequency: Counter[str] = Counter()
    for doc, tokens in zip(docs, raw_doc_tokens):
        counts = Counter(token for token in tokens if token in search_terms)
        doc["counts"] = counts
        frequency.update(counts.keys())

    average = sum(doc["length"] for doc in docs) / len(docs)
    bm25_scores: list[float] = []
    for doc in docs:
        score = 0.0
        for term, count in doc["counts"].items():
            idf = math.log(1 + (len(docs) - frequency[term] + 0.5) / (frequency[term] + 0.5))
            score += idf * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * doc["length"] / average))
        bm25_scores.append(score)

    if bm25_only:
        hits = [
            (i, bm25_scores[i])
            for i in range(len(docs))
            if bm25_scores[i] > 0
        ]
        hits.sort(key=lambda item: (-item[1], docs[item[0]]["id"]))
        return [
            _format_bill_hit(docs[i], query, score, dense=False, method="bm25")
            for i, score in hits[: max(1, min(12, int(limit)))]
        ]

    # Load persisted vectors from SQLite when available (and lazily sync missing bills).
    model = os.getenv("LOCAL_EMBEDDING_MODEL", "").strip()
    local_vecs: list[list[float]] = []
    dense_sims: list[float] | None = None
    query_local = local_embed(query)

    if vector_index is not None:
        bill_ids = [b["id"] for b in bills]
        stored = vector_index.load_bill_vectors(bill_ids, model)
        missing_bills = [b for b in bills if f"{b['id']}:overview" not in stored]
        if missing_bills:
            for b in missing_bills:
                vector_index.index_bill(b)
            stored = vector_index.load_bill_vectors(bill_ids, model)
        has_all_dense = bool(model) and all(stored.get(doc["id"], (None, None))[1] is not None for doc in docs)
        if has_all_dense:
            try:
                port = int(os.getenv("LOCAL_EMBEDDING_PORT", "11434"))
            except ValueError:
                port = 11434
            q_vec = _embed_batch_remote([query], model, port, time.monotonic() + 3)
            if q_vec:
                dense_sims = [_dot(q_vec[0], stored[doc["id"]][1] or []) for doc in docs]
        for doc in docs:
            entry = stored.get(doc["id"])
            local_vecs.append(entry[0] if entry and entry[0] else local_embed(doc["content"]))
    else:
        # Stateless mode (direct unit tests / no SQLite store).
        dense_sims = dense_scores([query] + [doc["content"] for doc in docs])
        local_vecs = [local_embed(doc["content"]) for doc in docs]

    intent = concepts(" ".join(sorted(search_terms)))
    concept_scores: list[float] = []
    local_vec_scores: list[float] = []
    query_local = local_embed(" ".join(sorted(search_terms))) if not bm25_only else query_local
    for i, doc in enumerate(docs):
        features = concepts(doc["content"])
        semantic = (
            len(intent & features) / math.sqrt(len(intent) * len(features))
            if intent and features
            else 0.0
        )
        concept_scores.append(semantic)
        local_vec_scores.append(_dot(query_local, local_vecs[i]))

    # Eligibility gate: prevent gibberish queries (e.g. "unrelatedxyz") from returning noise.
    eligible: set[int] = set()
    for i in range(len(docs)):
        has_bm25 = bm25_scores[i] > 0
        has_concept = concept_scores[i] > 0
        has_dense = dense_sims is not None and dense_sims[i] > 0.35
        has_fuzzy_vec = local_vec_scores[i] >= 0.42
        if has_bm25 or has_concept or has_dense or has_fuzzy_vec:
            eligible.add(i)
    if not eligible:
        return []

    if not use_rrf:
        scored = []
        for i in eligible:
            score = bm25_scores[i] / (1 + bm25_scores[i]) + 0.55 * concept_scores[i]
            if dense_sims is not None:
                score += max(0.0, dense_sims[i] - 0.35)
            scored.append((i, score))
        scored.sort(key=lambda item: (-item[1], docs[item[0]]["id"]))
        return [
            _format_bill_hit(docs[i], query, score, dense=dense_sims is not None, method="hybrid-linear")
            for i, score in scored[: max(1, min(12, int(limit)))]
        ]

    # Build rank lists for Reciprocal Rank Fusion (weighted so lexical precision leads,
    # concept/vector/neural lift synonyms & typos).
    rankings: list[list[int]] = []
    weights: list[float] = []

    bm25_ranked = sorted((i for i in eligible if bm25_scores[i] > 0), key=lambda i: (-bm25_scores[i], docs[i]["id"]))
    if bm25_ranked:
        rankings.append(bm25_ranked)
        weights.append(1.85)

    concept_ranked = sorted((i for i in eligible if concept_scores[i] > 0), key=lambda i: (-concept_scores[i], docs[i]["id"]))
    if concept_ranked:
        rankings.append(concept_ranked)
        weights.append(1.25)

    vec_ranked = sorted((i for i in eligible if local_vec_scores[i] > 0.12), key=lambda i: (-local_vec_scores[i], docs[i]["id"]))
    if vec_ranked:
        rankings.append(vec_ranked)
        weights.append(0.75)

    if dense_sims is not None:
        dense_ranked = sorted((i for i in eligible if dense_sims[i] > 0.35), key=lambda i: (-dense_sims[i], docs[i]["id"]))
        if dense_ranked:
            rankings.append(dense_ranked)
            weights.append(2.1)

    fused = _rrf_fuse(rankings, weights)

    # Lightweight cross-signal reranker: IDF term coverage, exact phrase, numeric tokens, kind alignment.
    q_numbers = set(re.findall(r"\d+(?:\.\d{1,2})?", query))
    phrase = re.sub(r"\s+", " ", lower_query).strip()
    max_bm25 = max(bm25_scores) if bm25_scores else 1.0
    reranked: list[tuple[int, float]] = []
    for i, base_score in fused.items():
        doc = docs[i]
        content_low = doc["content"].lower()
        boost = _kind_alignment_boost(doc["kind"], intent, lower_query)
        if max_bm25 > 0 and bm25_scores[i] > 0:
            boost += 0.032 * (bm25_scores[i] / max_bm25)
        if concept_scores[i] > 0:
            boost += 0.025 * concept_scores[i]
        if search_terms:
            boost += 0.015 * (len(doc["counts"]) / len(search_terms))
        if len(phrase) >= 6 and phrase in content_low:
            boost += 0.012
        if q_numbers:
            matched_nums = sum(1 for num in q_numbers if num in doc["content"])
            boost += 0.008 * min(2, matched_nums)
        if dense_sims is not None:
            boost += max(0.0, dense_sims[i] - 0.35) * 0.09
        reranked.append((i, base_score + boost))

    reranked.sort(
        key=lambda item: (
            -round(item[1], 6),
            "" if docs[item[0]]["bill"].get("billingPeriodEnd") else "1",
            -int(re.sub(r"\D", "", str(docs[item[0]]["bill"].get("billingPeriodEnd") or ""))[:8] or 0),
            docs[item[0]]["id"],
        )
    )
    cap = max(1, min(12, int(limit)))

    # Mild diversity dampening: avoid letting 4 chunks from one bill starve multi-bill queries.
    if len({doc["bill"]["id"] for doc in docs}) > 1 and cap >= 3:
        selected: list[tuple[int, float]] = []
        deferred: list[tuple[int, float]] = []
        per_bill: Counter[str] = Counter()
        for item in reranked:
            bid = docs[item[0]]["bill"]["id"]
            if per_bill[bid] < 2:
                selected.append(item)
                per_bill[bid] += 1
            else:
                deferred.append(item)
            if len(selected) >= cap:
                break
        if len(selected) < cap:
            selected.extend(deferred[: cap - len(selected)])
        final = selected
    else:
        final = reranked[:cap]

    return [
        _format_bill_hit(
            docs[i],
            query,
            round(score, 5),
            dense=dense_sims is not None,
            method="rrf-hybrid-dense" if dense_sims is not None else "rrf-hybrid",
        )
        for i, score in final
    ]


def _format_bill_hit(
    doc: dict[str, Any],
    query: str,
    score: float,
    *,
    dense: bool,
    method: str,
) -> dict[str, Any]:
    bill = doc["bill"]
    return {
        "id": doc["id"],
        "chunkId": doc["id"],
        "billId": bill["id"],
        "kind": doc["kind"],
        "title": f"{bill.get('provider') or 'Statement'} {doc['kind']}",
        "provider": bill.get("provider"),
        "periodEnd": bill.get("billingPeriodEnd"),
        "page": doc["page"],
        "lineStart": doc["lineStart"],
        "lineEnd": doc["lineEnd"],
        "snippet": best_snippet(doc["content"], query),
        "content": doc["content"],
        "score": score,
        "dense": dense,
        "method": method,
    }


def retrieve_policies(
    query: str,
    *,
    bill_type: str | None = None,
    limit: int = 3,
    vector_index: VectorIndex | None = None,
) -> list[dict[str, Any]]:
    """Retrieve educational reference policy/tariff/dispute snippets using RRF hybrid search."""
    cleaned = query.strip()[:1000]
    if not cleaned:
        return []
    if vector_index is not None:
        docs = vector_index.load_knowledge(bill_type)
    else:
        kind_filter = (bill_type or "").strip().lower()
        docs = []
        for entry in KNOWLEDGE_BASE:
            if kind_filter and kind_filter != "all" and entry["billType"] not in {kind_filter, "other"}:
                continue
            indexed_text = f"{entry['topic']}\n{entry['content']}\nKeywords: {entry['keywords']}"
            docs.append({
                "id": policy_code(entry["id"]),
                "entryId": entry["id"],
                "billType": entry["billType"],
                "topic": entry["topic"],
                "jurisdiction": entry["jurisdiction"],
                "source": entry["source"],
                "disclaimer": DISCLAIMER,
                "content": entry["content"],
                "localVec": local_embed(indexed_text),
                "denseVec": None,
            })
    if not docs:
        return []

    lower_q = cleaned.lower()
    q_terms = set(re.findall(r"\w+", lower_q)) - STOP
    q_concepts = concepts(cleaned)
    q_local = local_embed(cleaned)

    model = os.getenv("LOCAL_EMBEDDING_MODEL", "").strip()
    dense_sims: list[float] | None = None
    if model and all(doc.get("denseVec") for doc in docs):
        try:
            port = int(os.getenv("LOCAL_EMBEDDING_PORT", "11434"))
        except ValueError:
            port = 11434
        q_vec = _embed_batch_remote([cleaned], model, port, time.monotonic() + 3)
        if q_vec:
            dense_sims = [_dot(q_vec[0], doc["denseVec"]) for doc in docs]

    # BM25 over knowledge entries.
    freq: Counter[str] = Counter()
    doc_tokens: list[tuple[Counter[str], int]] = []
    for doc in docs:
        full_text = f"{doc.get('topic', '')} {doc['content']}".lower()
        toks = re.findall(r"\w+", full_text)
        counts = Counter(t for t in toks if t in q_terms)
        freq.update(counts.keys())
        doc_tokens.append((counts, max(1, len(toks))))
    avg_len = sum(l for _, l in doc_tokens) / len(doc_tokens)

    bm25_scores: list[float] = []
    concept_scores: list[float] = []
    vec_scores: list[float] = []
    eligible: set[int] = set()
    for i, doc in enumerate(docs):
        counts, length = doc_tokens[i]
        bm = 0.0
        for term, count in counts.items():
            idf = math.log(1 + (len(docs) - freq[term] + 0.5) / (freq[term] + 0.5))
            bm += idf * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * length / avg_len))
        bm25_scores.append(bm)
        feats = concepts(f"{doc.get('topic', '')} {doc['content']}")
        cs = len(q_concepts & feats) / math.sqrt(len(q_concepts) * len(feats)) if q_concepts and feats else 0.0
        concept_scores.append(cs)
        vs = _dot(q_local, doc["localVec"]) if doc.get("localVec") else 0.0
        vec_scores.append(vs)
        if bm > 0 or cs > 0 or (dense_sims is not None and dense_sims[i] > 0.35) or vs >= 0.34:
            eligible.add(i)
    if not eligible:
        return []

    rankings: list[list[int]] = []
    weights: list[float] = []
    bm_r = sorted((i for i in eligible if bm25_scores[i] > 0), key=lambda i: (-bm25_scores[i], docs[i]["id"]))
    if bm_r:
        rankings.append(bm_r)
        weights.append(1.2)
    c_r = sorted((i for i in eligible if concept_scores[i] > 0), key=lambda i: (-concept_scores[i], docs[i]["id"]))
    if c_r:
        rankings.append(c_r)
        weights.append(1.1)
    v_r = sorted((i for i in eligible if vec_scores[i] > 0.08), key=lambda i: (-vec_scores[i], docs[i]["id"]))
    if v_r:
        rankings.append(v_r)
        weights.append(0.85)
    if dense_sims is not None:
        d_r = sorted((i for i in eligible if dense_sims[i] > 0.35), key=lambda i: (-dense_sims[i], docs[i]["id"]))
        if d_r:
            rankings.append(d_r)
            weights.append(1.4)

    fused = _rrf_fuse(rankings, weights)
    target_type = (bill_type or "").strip().lower()
    scored = []
    for i, base in fused.items():
        boost = 0.008 if target_type and docs[i]["billType"] == target_type else 0.0
        scored.append((i, base + boost))
    scored.sort(key=lambda item: (-item[1], docs[item[0]]["id"]))
    cap = max(1, min(6, int(limit)))
    return [
        {
            "id": docs[i]["id"],
            "topic": docs[i].get("topic", docs[i]["id"]),
            "billType": docs[i]["billType"],
            "jurisdiction": docs[i].get("jurisdiction", "General"),
            "source": docs[i].get("source", "Reference knowledge base"),
            "disclaimer": docs[i].get("disclaimer", DISCLAIMER),
            "content": docs[i]["content"],
            "snippet": best_snippet(docs[i]["content"], cleaned, 220),
            "score": round(score, 5),
            "dense": dense_sims is not None,
        }
        for i, score in scored[:cap]
    ]
