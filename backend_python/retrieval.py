"""Request-scoped hybrid retrieval. No embeddings or statement text persist here."""

import json
import math
import os
import re
import time
import urllib.request
from collections import Counter
from typing import Any

STOP = set("a an and are about at be bill bills can did do for from how i in is it me my of on or please show tell the this to was what when which with you your".split())

# Sparse concept embeddings for common billing terms work without a model download.
CONCEPTS = {
    group.split()[0]: set(group.split()) for group in (
        "electricity electric energy power kwh utility",
        "mobile cellular cellphone phone telecom postpaid",
        "internet wifi broadband fiber fibre router modem",
        "medical healthcare hospital clinic doctor consultation",
        "lab laboratory diagnostic diagnostics blood",
        "duplicate duplicates twice double doubled repeated repeating redundant",
        "anomaly anomalies unusual suspicious disputable dispute flagged findings",
        "tax taxes gst cgst igst sgst vat duty duties levy levies cess",
        "fee fees surcharge surcharges penalty penalties",
        "late overdue delayed delinquent",
        "credit credits refund refunds discount rebate cashback waiver",
        "subscription subscriptions recurring monthly membership rental",
        "due deadline payable",
        "total spending spend spent expenditure cost amount",
        "usage consumption consumed",
    )
}


def concepts(text: str) -> set[str]:
    words = set(re.findall(r"[a-z0-9]+", text.lower()))
    return {key for key, synonyms in CONCEPTS.items() if words & synonyms}


def chunks(bill):
    yield "overview", (
        f"Provider: {bill.get('provider') or 'Unknown'}; type: {bill.get('billType')}; "
        f"currency: {bill.get('currency')}; total: {bill.get('totalAmount')}; "
        f"billing period: {bill.get('billingPeriodStart')} to {bill.get('billingPeriodEnd')}; "
        f"due date: {bill.get('dueDate')}; file: {bill.get('originalFilename')}"
    )
    yield "charges", "\n".join(
        f"{c.get('description')} | amount {c.get('amount')} {bill.get('currency') or ''} | "
        f"category {c.get('category')} | {c.get('explanation') or ''}" for c in bill.get("charges", [])
    )
    yield "findings", "\n".join(
        f"{a.get('title')} | {a.get('severity')} | {a.get('description')} | "
        f"evidence: {a.get('evidence')} | recommendation: {a.get('recommendation')}"
        for a in bill.get("anomalies", [])
    )
    yield "statement", bill.get("extractedText") or ""


def passages(text):
    # Prefer complete lines and retain the tail of long statements.
    start = 0
    while start < len(text):
        end = min(start + 1400, len(text))
        if end < len(text):
            boundary = text.rfind("\n", start + 700, end)
            if boundary != -1:
                end = boundary + 1
        yield text[start:end]
        start = end if text[end - 1] == "\n" or end == len(text) else end - 100


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


LOCAL_HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def dense_scores(inputs: list[str]) -> list[float] | None:
    """Optional local model. Fall back atomically on timeout or invalid output."""
    model = os.getenv("LOCAL_EMBEDDING_MODEL", "").strip()
    if not model or len(inputs) > 257:
        return None
    try:
        port = int(os.getenv("LOCAL_EMBEDDING_PORT", "11434"))
        if not 1 <= port <= 65535:
            return None
        url = f"http://127.0.0.1:{port}/v1/embeddings"
        deadline = time.monotonic() + 5
        vectors = []
        for start in range(0, len(inputs), 32):
            batch = inputs[start:start+32]
            request = urllib.request.Request(
                url, data=json.dumps({"model": model, "input": batch}).encode(),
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
                vectors.append([v / length for v in vector])
        return [sum(x*y for x, y in zip(vectors[0], vec)) for vec in vectors[1:]]
    except (OSError, ValueError, TypeError, KeyError, OverflowError):
        return None


def retrieve(bills: list[dict[str, Any]], query: str, limit: int = 8) -> list[dict[str, Any]]:
    query = query.strip()[:2000]
    terms = set(re.findall(r"\w+", query.lower())) - STOP
    if not terms:
        return []
    docs = []
    frequency = Counter()
    for bill in bills:
        for kind, text in chunks(bill):
            for index, content in enumerate(passages(text)):
                tokens = re.findall(r"\w+", content.lower())
                if tokens:
                    counts = Counter(token for token in tokens if token in terms)
                    frequency.update(counts.keys())
                    docs.append((bill, kind, index, content, counts, len(tokens)))
    if not docs:
        return []
    average = sum(doc[-1] for doc in docs) / len(docs)
    dense = dense_scores([query] + [doc[3] for doc in docs])
    intent = concepts(query)
    ranked = []
    for position, (bill, kind, index, content, counts, length) in enumerate(docs):
        bm25 = 0.0
        for term, count in counts.items():
            idf = math.log(1 + (len(docs) - frequency[term] + 0.5) / (frequency[term] + 0.5))
            bm25 += idf * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * length / average))
        features = concepts(content)
        # Cosine similarity of binary concept vectors, plus optional neural similarity.
        semantic = len(intent & features) / math.sqrt(len(intent)*len(features)) if intent and features else 0
        score = bm25 / (1 + bm25) + 0.55 * semantic
        if dense is not None:
            score += max(0, dense[position] - 0.35)
        if score > 0:
            ranked.append({
                "id": f"{bill['id']}:{kind}" + (f":{index}" if index else ""),
                "billId": bill["id"], "title": f"{bill.get('provider') or 'Statement'} {kind}",
                "provider": bill.get("provider"), "periodEnd": bill.get("billingPeriodEnd"),
                "content": content, "score": score, "dense": dense is not None,
            })
    ranked.sort(key=lambda item: (-item["score"], item["id"]))
    return ranked[:max(1, min(12, int(limit)))]
