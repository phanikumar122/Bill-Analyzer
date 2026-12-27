"""Agentic verification, grounded dispute drafting, and human-in-the-loop proposals."""

from __future__ import annotations

import json
import math
import re
from typing import Any

if __package__:
    from .knowledge_base import DISCLAIMER
    from .retrieval import best_snippet, retrieve, retrieve_policies
else:
    from knowledge_base import DISCLAIMER
    from retrieval import best_snippet, retrieve, retrieve_policies


# Extract explicit currency amounts or percentages (e.g., INR 983.28, ₹1,650.00, $42.00, 17.9%).
CURRENCY_NUM_RE = re.compile(
    r"(?:(?:₹|€|£|CA\$|A\$|\$|\b(?:INR|USD|EUR|GBP|CAD|AUD|Rs\.?))\s*(-?\d[\d,]*(?:\.\d{1,2})?))"
    r"|(?<![A-Za-z0-9.])(-?\d[\d,]*\.\d{2})(?![A-Za-z0-9.])"
)
PERCENT_RE = re.compile(r"(-?\d+(?:\.\d{1,2})?)\s*%")


def _extract_numbers_from_text(text: str) -> list[float]:
    values: list[float] = []
    for match in re.finditer(r"-?\d[\d,]*(?:\.\d{1,4})?", text):
        try:
            num = float(match.group(0).replace(",", ""))
        except ValueError:
            continue
        if math.isfinite(num):
            values.append(round(num, 2))
            values.append(round(abs(num), 2))
    return values


def collect_allowed_numbers(evidence_items: list[Any]) -> set[float]:
    """Collect every numeric figure present in structured bills, tool outputs, and retrieved text."""
    allowed: set[float] = set()

    def walk(value: Any) -> None:
        if value is None or isinstance(value, bool):
            return
        if isinstance(value, (int, float)):
            if math.isfinite(value):
                allowed.add(round(float(value), 2))
                allowed.add(round(abs(float(value)), 2))
                # Allow 1-decimal rounded percentages computed from 2-decimal values.
                allowed.add(round(float(value), 1))
                allowed.add(round(abs(float(value)), 1))
        elif isinstance(value, str):
            for num in _extract_numbers_from_text(value):
                allowed.add(num)
                allowed.add(round(num, 1))
        elif isinstance(value, dict):
            for k, v in value.items():
                if k in {"score", "lineStart", "lineEnd", "page", "chunkIndex", "billCount"}:
                    continue
                walk(v)
        elif isinstance(value, (list, tuple, set)):
            for item in value:
                walk(item)

    walk(evidence_items)
    return allowed


def _is_supported_number(value: float, allowed: set[float], tol: float = 0.05) -> bool:
    target = round(abs(value), 2)
    for candidate in allowed:
        if abs(candidate - target) <= tol:
            return True
    return False


def verify_grounding(
    text: str,
    *,
    allowed_bill_tags: set[str],
    allowed_policy_tags: set[str],
    evidence_items: list[Any],
    require_citations: bool = False,
) -> dict[str, Any]:
    """Verify inline citation tags and numeric claims against retrieved evidence & tool outputs."""
    bill_refs = set(re.findall(r"\[(B-[a-zA-Z0-9_-]+)\]", text))
    policy_refs = set(re.findall(r"\[(P-[a-zA-Z0-9_-]+)\]", text))

    unknown_bill = sorted(bill_refs - allowed_bill_tags)
    unknown_policy = sorted(policy_refs - allowed_policy_tags)
    unknown_all = unknown_bill + unknown_policy
    valid_refs = sorted((bill_refs & allowed_bill_tags) | (policy_refs & allowed_policy_tags))
    total_refs = len(bill_refs) + len(policy_refs)
    citation_precision = round(len(valid_refs) / total_refs, 3) if total_refs else None

    allowed_nums = collect_allowed_numbers(evidence_items)
    claimed_nums: list[float] = []
    for m in CURRENCY_NUM_RE.finditer(text):
        raw = m.group(1) or m.group(2)
        if not raw:
            continue
        try:
            claimed_nums.append(round(abs(float(raw.replace(",", ""))), 2))
        except ValueError:
            continue
    for m in PERCENT_RE.finditer(text):
        try:
            claimed_nums.append(round(abs(float(m.group(1))), 2))
        except ValueError:
            continue

    unique_claims = sorted(set(claimed_nums))
    unsupported = [num for num in unique_claims if not _is_supported_number(num, allowed_nums)]
    numeric_rate = (
        round((len(unique_claims) - len(unsupported)) / len(unique_claims), 3)
        if unique_claims
        else 1.0
    )
    missing_inline = bool(require_citations and (allowed_bill_tags or allowed_policy_tags) and not valid_refs)
    verified = not unknown_all and not unsupported and not missing_inline

    return {
        "verified": verified,
        "explicitCitations": bool(bill_refs or policy_refs),
        "validCitations": valid_refs,
        "unknownCitations": unknown_all,
        "missingInlineCitations": missing_inline,
        "citationPrecision": citation_precision,
        "numericClaimsChecked": len(unique_claims),
        "unsupportedNumbers": unsupported,
        "numericFaithfulness": numeric_rate,
    }


def _money(value: float | None, currency: str | None) -> str:
    if value is None:
        return "not available"
    symbols = {"USD": "$", "INR": "₹", "EUR": "€", "GBP": "£", "CAD": "CA$", "AUD": "A$"}
    return f"{symbols.get(currency, currency + ' ' if currency else '')}{value:,.2f}"


def suggest_charge_reclassifications(bill: dict[str, Any], classify_fn) -> list[dict[str, Any]]:
    """Detect itemized charges whose current category disagrees with deterministic taxonomy."""
    proposals: list[dict[str, Any]] = []
    for charge in bill.get("charges", []):
        desc = charge.get("description") or ""
        current = charge.get("category") or "other"
        suggested = classify_fn(desc)
        if suggested != current and current in {"other", "service"} and suggested in {
            "tax", "fee", "credit", "subscription", "consumption"
        }:
            proposals.append({
                "billId": bill["id"],
                "type": "reclassify_charge",
                "title": f"Reclassify '{desc}' to {suggested}",
                "reason": (
                    f"Line item '{desc}' is currently labeled '{current}', "
                    f"which affects tax/fee summaries. Reclassifying it to '{suggested}' improves accuracy."
                ),
                "payload": {
                    "billId": bill["id"],
                    "chargeId": charge["id"],
                    "description": desc,
                    "fromCategory": current,
                    "toCategory": suggested,
                },
            })
    return proposals


def build_finding_proposals(bill: dict[str, Any], findings: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    proposals: list[dict[str, Any]] = []
    for finding in findings if findings is not None else bill.get("anomalies", []):
        status = finding.get("status", "open")
        if status == "open" and finding.get("severity") in {"High", "Medium"}:
            proposals.append({
                "billId": bill["id"],
                "type": "mark_finding_disputed",
                "title": f"Mark finding disputed: {finding.get('title')}",
                "reason": (
                    f"[{finding.get('severity')}] {finding.get('evidence') or finding.get('description')}. "
                    "Approve to flag this item as disputed on your bill record."
                ),
                "payload": {
                    "billId": bill["id"],
                    "findingId": finding["id"],
                    "findingTitle": finding.get("title"),
                    "fromStatus": status,
                    "toStatus": "disputed",
                },
            })
    return proposals


def build_grounded_dispute(
    bill: dict[str, Any],
    *,
    user_name: str,
    anomaly: dict[str, Any] | None,
    tone: str,
    comparison: dict[str, Any] | None,
    prior_bill: dict[str, Any] | None,
    vector_index=None,
    provider_call=None,
) -> dict[str, Any]:
    """Multi-step agentic dispute drafter grounded in bill passages, comparison, and reference policies."""
    tone_norm = tone if tone in {"polite", "firm", "formal"} else "polite"
    provider = bill.get("provider") or "the billing provider"
    period_start = bill.get("billingPeriodStart") or "start of cycle"
    period_end = bill.get("billingPeriodEnd") or "end of cycle"
    account = (bill.get("customer") or {}).get("accountNumber")
    masked_account = f"•••• {account[-4:]}" if account and len(account) > 4 else (account or "on file")

    query = " ".join(filter(None, [
        bill.get("billType"),
        anomaly.get("title") if anomaly else "billing review",
        anomaly.get("type") if anomaly else "",
        anomaly.get("evidence") if anomaly else "",
        "dispute evidence escalation",
    ]))

    # Step 1: Retrieve exact bill passages (line-level citations).
    bill_hits = retrieve([bill], query, 3, vector_index=vector_index)
    # Step 2: Retrieve relevant reference policies/rules.
    policy_hits = retrieve_policies(query, bill_type=bill.get("billType"), limit=2, vector_index=vector_index)
    # Include comparison prior bill in citations if relevant to a spike finding.
    cited_bills = [bill]
    if comparison and prior_bill and anomaly and anomaly.get("type") == "bill_spike":
        cited_bills.append(prior_bill)

    bill_tag = "B-" + bill["id"][:8]
    citations = []
    seen_bill_chunks: set[str] = set()
    for hit in bill_hits:
        if hit["id"] in seen_bill_chunks:
            continue
        seen_bill_chunks.add(hit["id"])
        citations.append({
            "id": "B-" + hit["billId"][:8],
            "billId": hit["billId"],
            "chunkId": hit["id"],
            "kind": hit["kind"],
            "title": hit["title"],
            "provider": hit["provider"],
            "periodEnd": hit["periodEnd"],
            "page": hit["page"],
            "lineStart": hit["lineStart"],
            "lineEnd": hit["lineEnd"],
            "snippet": hit["snippet"],
            "score": hit["score"],
        })
    if prior_bill and comparison and anomaly and anomaly.get("type") == "bill_spike":
        citations.append({
            "id": "B-" + prior_bill["id"][:8],
            "billId": prior_bill["id"],
            "chunkId": f"{prior_bill['id']}:overview",
            "kind": "overview",
            "title": f"{prior_bill.get('provider') or 'Prior'} overview",
            "provider": prior_bill.get("provider"),
            "periodEnd": prior_bill.get("billingPeriodEnd"),
            "page": 1,
            "lineStart": 1,
            "lineEnd": 1,
            "snippet": f"Previous total {_money(comparison['previousTotal'], bill.get('currency'))} ({prior_bill.get('billingPeriodEnd')})",
            "score": 0.0,
        })

    trace = [
        {
            "tool": "search_bills",
            "input": {"billId": bill["id"], "query": query[:140], "limit": 3},
            "summary": f"retrieved {len(bill_hits)} grounded bill passage(s)",
        },
        {
            "tool": "search_policies",
            "input": {"billType": bill.get("billType"), "query": query[:140], "limit": 2},
            "summary": f"retrieved {len(policy_hits)} reference policy note(s)",
        },
    ]
    if comparison:
        trace.append({
            "tool": "compare_bills",
            "input": {"billId": bill["id"], "previousId": comparison["previousId"]},
            "summary": f"loaded delta {_money(comparison.get('absoluteChange'), bill.get('currency'))}",
        })

    evidence_items: list[Any] = [bill, bill_hits, policy_hits]
    if comparison:
        evidence_items.append(comparison)

    allowed_bill_tags = {"B-" + b["id"][:8] for b in cited_bills}
    allowed_policy_tags = {p["id"] for p in policy_hits}

    # Step 3: Optionally draft via live LLM provider with self-repair verification.
    draft_result = None
    if provider_call is not None:
        draft_result = provider_call(
            bill=bill,
            anomaly=anomaly,
            tone=tone_norm,
            bill_hits=bill_hits,
            policy_hits=policy_hits,
            comparison=comparison,
            user_name=user_name,
            bill_tag=bill_tag,
        )

    engine = "grounded-agent-local"
    model = None
    if draft_result and isinstance(draft_result.get("body"), str) and isinstance(draft_result.get("subject"), str):
        subject = draft_result["subject"].strip()[:200]
        body = draft_result["body"].strip()[:4000]
        key_points = [str(p)[:220] for p in draft_result.get("keyPoints", []) if isinstance(p, str)][:6]
        verification = verify_grounding(
            subject + "\n" + body,
            allowed_bill_tags=allowed_bill_tags,
            allowed_policy_tags=allowed_policy_tags,
            evidence_items=evidence_items,
            require_citations=False,
        )
        if verification["verified"]:
            engine = "provider-agent"
            model = draft_result.get("model")
        else:
            draft_result = None

    # Deterministic, evidence- and policy-grounded synthesis (always verified!).
    if not draft_result:
        issue = anomaly["title"] if anomaly else "a billing discrepancy"
        amount_str = _money(anomaly.get("amount"), bill.get("currency")) if anomaly and anomaly.get("amount") is not None else None
        total_str = _money(bill.get("totalAmount"), bill.get("currency"))
        greeting = (
            "Hello Billing Support,"
            if tone_norm == "polite"
            else "Dear Billing Review Team,"
            if tone_norm == "firm"
            else "Dear Sir/Madam,"
        )
        opening = {
            "polite": f"I would appreciate your help reviewing {issue} on my {bill.get('billType')} statement from {provider}.",
            "firm": f"I am formally questioning {issue} on my {bill.get('billType')} statement from {provider} and request a prompt review before payment.",
            "formal": f"Please accept this written notice requesting an itemized billing review regarding {issue} on my {bill.get('billType')} account with {provider}.",
        }[tone_norm]

        details = [
            f"- Statement period: {period_start} to {period_end}",
            f"- Account reference: {masked_account}",
            f"- Statement total: {total_str} [{bill_tag}]",
        ]
        if amount_str:
            details.append(f"- Disputed / flagged amount: {amount_str} [{bill_tag}]")
        if anomaly and anomaly.get("evidence"):
            details.append(f"- Evidence from statement: {anomaly['evidence']} [{bill_tag}]")
        if bill_hits:
            top = bill_hits[0]
            details.append(
                f"- Source line reference (page {top['page']}, lines {top['lineStart']}-{top['lineEnd']}): "
                f"\"{best_snippet(top['content'], query, 140)}\" [{bill_tag}]"
            )
        if comparison and comparison.get("absoluteChange") is not None and anomaly and anomaly.get("type") == "bill_spike":
            pct = f" ({abs(comparison['percentChange']):.1f}%)" if comparison.get("percentChange") is not None else ""
            prior_tag = "B-" + comparison["previousId"][:8]
            details.append(
                f"- Prior-cycle comparison: changed by {_money(abs(comparison['absoluteChange']), bill.get('currency'))}{pct} "
                f"from {_money(comparison['previousTotal'], bill.get('currency'))} [{prior_tag}] to {total_str} [{bill_tag}]"
            )

        policy_line = ""
        if policy_hits:
            first_policy = policy_hits[0]
            policy_line = (
                f"\n\nBasis for review [{first_policy['id']}]: "
                f"{first_policy['topic']} — {best_snippet(first_policy['content'], query, 220)}"
            )

        ask = {
            "polite": "Could you please confirm whether this charge is valid, share the supporting breakdown, and issue a credit or revised invoice if it was billed in error?",
            "firm": "Please provide itemized documentation supporting this line item and issue a corrected statement or credit adjustment within 7 business days, along with a written ticket/SR number.",
            "formal": "I respectfully request written confirmation of this dispute ticket, itemized supporting records, and a revised statement or appropriate credit adjustment within 7-10 business days, failing which I may escalate the matter through your nodal/appellate review process.",
        }[tone_norm]

        subject = f"Billing review request: {issue} ({period_end})"
        body = (
            f"{greeting}\n\n{opening}\n\n"
            f"Summary of details:\n" + "\n".join(details) +
            f"{policy_line}\n\n{ask}\n\nThank you,\n{user_name}"
        )
        key_points = [
            issue,
            anomaly.get("recommendation") if anomaly and anomaly.get("recommendation") else "Request an itemized breakdown and confirmation ticket.",
        ]
        if amount_str:
            key_points.append(f"Flagged amount: {amount_str}")
        for p in policy_hits:
            key_points.append(f"Reference ({p['id']}): {p['topic']}")
        verification = verify_grounding(
            subject + "\n" + body,
            allowed_bill_tags=allowed_bill_tags,
            allowed_policy_tags=allowed_policy_tags,
            evidence_items=evidence_items,
            require_citations=True,
        )

    trace.append({
        "tool": "verify_grounding",
        "input": {"numericClaims": verification["numericClaimsChecked"]},
        "summary": (
            f"verified ({verification['numericClaimsChecked']} numeric claim(s), "
            f"{len(verification['validCitations'])} citation(s))"
            if verification["verified"]
            else f"flagged {len(verification['unsupportedNumbers'])} unsupported number(s)"
        ),
    })

    # Step 4: Propose a safe human-in-the-loop action to record the dispute status.
    proposed_actions: list[dict[str, Any]] = [
        {
            "billId": bill["id"],
            "type": "save_dispute_draft",
            "title": "Save dispute draft & track status",
            "reason": "Approve to store this draft in your bill record and mark the related finding as disputed.",
            "payload": {
                "billId": bill["id"],
                "findingId": anomaly["id"] if anomaly else None,
                "findingTitle": anomaly["title"] if anomaly else "General statement review",
                "subject": subject,
                "body": body,
                "tone": tone_norm,
            },
        }
    ]

    return {
        "subject": subject,
        "body": body,
        "keyPoints": key_points[:6],
        "engine": engine,
        "model": model,
        "citations": citations,
        "policyCitations": policy_hits,
        "disclaimer": DISCLAIMER,
        "verification": verification,
        "trace": trace,
        "proposedActions": proposed_actions,
    }


def format_grounded_snippet_answer(sources: list[dict[str, Any]], query: str, policies: list[dict[str, Any]]) -> str:
    """Synthesize a concise, grounded local answer citing passage line numbers instead of raw text dumps."""
    top = sources[0]
    snippet = best_snippet(top["content"], query, 220)
    tag = "B-" + top["billId"][:8]
    location = (
        f"page {top['page']}, lines {top['lineStart']}-{top['lineEnd']}"
        if top["kind"] == "statement"
        else top["kind"]
    )
    parts = [f"From {top.get('provider') or 'your statement'} ({location}) [{tag}]: {snippet}"]
    if len(sources) > 1 and sources[1]["billId"] != top["billId"]:
        other = sources[1]
        other_tag = "B-" + other["billId"][:8]
        parts.append(
            f"Also relevant — {other.get('provider') or 'Statement'} ({other['kind']}) [{other_tag}]: "
            f"{best_snippet(other['content'], query, 160)}"
        )
    if policies:
        p = policies[0]
        parts.append(f"Reference ({p['topic']}) [{p['id']}]: {best_snippet(p['content'], query, 180)}")
    return "\n".join(parts)
