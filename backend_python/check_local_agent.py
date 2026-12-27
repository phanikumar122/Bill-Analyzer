"""Live, keyless tool-call check using only synthetic data and a loopback model."""

import os
import re


def main():
    os.environ["SQLITE_PATH"] = ":memory:"
    from backend_python import server

    settings = server.default_ai_settings()
    if not server.is_local_endpoint(settings["baseUrl"]) or not os.getenv("AI_MODEL", "").strip():
        raise SystemExit("Set AI_BASE_URL to a loopback /v1 endpoint and AI_MODEL to a local tool-capable model.")
    settings.update(enabled=True, apiKey="", temperature=0)
    records = []
    for filename, text in server.DEMO_BILLS:
        record, _ = server.analyze_bill("synthetic", filename, text, records, demo=True)
        records.append(record)
    question = ("Use get_spending_summary once for all my fees and taxes combined across all bills. "
                "Report the combined INR amount to two decimal places and cite the source bills.")
    response = server.provider_chat(question, [], records, settings=settings)
    if not response or response["engine"] != "provider-agent":
        raise SystemExit("No usable live agent response. Check the loopback server, model and tool support.")
    steps = response["trace"][1:]  # Initial retrieval is automatic.
    if not any(step["tool"] == "get_spending_summary" and
               step["billCount"] == 4 and
               sorted(step["input"].get("categories", [])) == ["fee", "tax"] for step in steps):
        raise SystemExit("The model did not request the combined fee and tax calculation for all four relevant bills.")
    if not re.search(r"(?<![\d.])983\.28(?!\d)", response["answer"]):
        raise SystemExit("The live answer did not contain the expected INR 983.28.")
    relevant = {b["id"] for b in records if any(c["category"] in {"fee", "tax"} for c in b["charges"])}
    if not relevant.issubset({citation["billId"] for citation in response["citations"]}):
        raise SystemExit("Missing supporting bills in the live response.")
    print("Live tool call passed with INR 983.28 and all four supporting bills.")


if __name__ == "__main__":
    main()
