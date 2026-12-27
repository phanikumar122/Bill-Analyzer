import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault("SQLITE_PATH", os.path.join(tempfile.gettempdir(), "smart-bill-agent-tests.sqlite"))

from backend_python import server


def bill(bill_id: str, *, amount: float = 100.0, provider: str = "North Utility") -> dict:
    return {
        "id": bill_id,
        "userId": "user-a",
        "provider": provider,
        "billType": "electricity",
        "currency": "USD",
        "totalAmount": amount,
        "billingPeriodStart": "2026-01-01",
        "billingPeriodEnd": "2026-01-31",
        "dueDate": "2026-02-10",
        "originalFilename": f"{bill_id}.txt",
        "extractedText": f"{provider}\nLate fee: ${amount:.2f}",
        "extractionStatus": "verified",
        "customer": {"accountNumber": "acct-a"},
        "charges": [{"id": f"charge-{bill_id}", "description": "Late fee", "amount": amount, "category": "fee", "explanation": "Provider fee"}],
        "anomalies": [{"id": f"finding-{bill_id}", "severity": "Medium", "title": "Late fee", "description": "Fee needs review", "evidence": "Late fee line", "recommendation": "Check payment date", "amount": amount}],
    }


class FakeResponse:
    def __init__(self, value: dict):
        self.value = value

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def read(self):
        return json.dumps(self.value).encode()


class AgentTests(unittest.TestCase):
    def test_ai_endpoint_allows_https_and_loopback_http_only(self):
        for endpoint in ("https://nousai.site/api/v1", "http://localhost:4000/v1", "http://127.0.0.1:8080"):
            with self.subTest(endpoint=endpoint):
                self.assertTrue(server.valid_ai_endpoint(endpoint))
        for endpoint in ("http://nousai.site/api/v1", "file:///tmp/provider", "https://user:pass@example.com/v1", "https://example.com/v1#fragment", "not a URL"):
            with self.subTest(endpoint=endpoint):
                self.assertFalse(server.valid_ai_endpoint(endpoint))

    def test_nous_defaults_ignore_legacy_config_without_rewriting_it(self):
        legacy_config = json.dumps({"baseUrl": "https://agentrouter.org/v1", "model": "old-model", "apiKey": "keep-on-disk", "enabled": True})
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "ai-config.json"
            path.write_text(legacy_config)
            with patch.object(server, "SETTINGS_PATH", path), patch.dict(os.environ, {"NOUS_API_KEY": "nous-test-key", "AI_API_KEY": "", "AI_BASE_URL": server.NOUS_BASE_URL, "AI_MODEL": server.NOUS_MODEL}):
                settings = server.get_ai_settings()
            self.assertEqual(settings["baseUrl"], server.NOUS_BASE_URL)
            self.assertEqual(settings["model"], server.NOUS_MODEL)
            self.assertEqual(settings["apiKey"], "nous-test-key")
            self.assertEqual(path.read_text(), legacy_config)

    def test_retrieval_ranks_charge_content_and_is_bounded(self):
        records = [bill("bill-a"), bill("bill-b", provider="South Internet")]
        records[0]["extractedText"] += "\nMeter reading adjustment"
        results = server.retrieve(records, "why is the late fee on my North Utility bill", 99)
        self.assertLessEqual(len(results), 12)
        self.assertEqual(results[0]["billId"], "bill-a")
        self.assertIn("Late fee", results[0]["content"])

    def test_tools_only_return_owned_input_records_and_findings(self):
        owned = bill("owned")
        other = bill("other", provider="Other Utility")
        details, detail_ids = server.run_agent_tool("get_bill_details", {"billId": "other"}, [owned])
        self.assertEqual(details, {"error": "bill not found"})
        self.assertEqual(detail_ids, [])
        findings, finding_ids = server.run_agent_tool("list_findings", {}, [owned])
        self.assertEqual(findings["count"], 1)
        self.assertEqual(finding_ids, ["owned"])
        totals, cited_ids = server.run_agent_tool("get_spending_summary", {}, [owned])
        self.assertEqual(totals["summary"], [{"currency": "USD", "total": 100.0, "billCount": 1}])
        self.assertNotIn(other["id"], cited_ids)

    def test_comparison_tool_requires_eligible_user_bill(self):
        current = bill("current", amount=140)
        previous = bill("previous", amount=100)
        previous["billingPeriodEnd"] = "2025-12-31"
        result, used_ids = server.run_agent_tool("compare_bills", {"billId": "current", "previousId": "previous"}, [current, previous])
        self.assertEqual(result["previousId"], "previous")
        self.assertEqual(result["comparison"]["absoluteChange"], 40)
        self.assertEqual(used_ids, ["current", "previous"])
        rejected, _ = server.run_agent_tool("compare_bills", {"billId": "current", "previousId": "not-owned"}, [current, previous])
        self.assertEqual(rejected, {"error": "previous bill is not eligible for comparison"})

    def test_local_agent_keeps_currency_groups_separate(self):
        usd = bill("usd", amount=120)
        eur = bill("eur", amount=90)
        eur["currency"] = "EUR"
        result = server.local_agent([usd, eur], "summarize my total spending")
        self.assertIn("$120.00 USD", result["answer"])
        self.assertIn("€90.00 EUR", result["answer"])
        self.assertIn("Highest by currency", result["answer"])

    def test_provider_agent_runs_tool_then_returns_trace_and_citations(self):
        calls = []
        responses = [
            {"model": "mock-model", "choices": [{"message": {"role": "assistant", "content": None, "tool_calls": [{"id": "call-1", "type": "function", "function": {"name": "get_spending_summary", "arguments": "{}"}}]}}]},
            {"model": "mock-model", "choices": [{"message": {"role": "assistant", "content": "Your analyzed spending is $100.00 USD. [B-owned]."}}]},
        ]

        def fake_open(request, timeout):
            calls.append(json.loads(request.data))
            return FakeResponse(responses.pop(0))

        settings = {"enabled": True, "baseUrl": "https://provider.example/v1", "apiKey": "test-key", "model": "mock-model", "chatPath": "/chat/completions", "temperature": 0.2, "timeoutMs": 1000, "maxTokens": 300, "extraHeaders": {}}
        with patch.object(server, "get_ai_settings", return_value=settings), patch.object(server.urllib.request, "urlopen", side_effect=fake_open):
            result = server.provider_chat("Summarize late fees", [], [bill("owned")])

        self.assertIsNotNone(result)
        self.assertEqual(result["engine"], "provider-agent")
        self.assertEqual([step["tool"] for step in result["trace"]], ["search_bills", "get_spending_summary"])
        self.assertEqual([citation["billId"] for citation in result["citations"]], ["owned"])
        self.assertEqual(calls[1]["messages"][-1]["role"], "tool")
        self.assertIn("[B-owned]", calls[0]["messages"][0]["content"])

    def test_provider_agent_uses_nous_compatible_endpoint_model_and_auth(self):
        captured = {}

        def fake_open(request, timeout):
            captured["url"] = request.full_url
            captured["authorization"] = request.get_header("Authorization")
            captured["body"] = json.loads(request.data)
            return FakeResponse({"model": server.NOUS_MODEL, "choices": [{"message": {"content": "Connected."}}]})

        settings = {"enabled": True, "baseUrl": server.NOUS_BASE_URL, "apiKey": "nous-test-key", "model": server.NOUS_MODEL,
                    "chatPath": "/chat/completions", "temperature": 0.2, "timeoutMs": 1000, "maxTokens": 300, "extraHeaders": {}}
        with patch.object(server.urllib.request, "urlopen", side_effect=fake_open):
            result = server.provider_chat("Check provider", [], [], settings=settings)
        self.assertEqual(captured["url"], "https://nousai.site/api/v1/chat/completions")
        self.assertEqual(captured["authorization"], "Bearer nous-test-key")
        self.assertEqual(captured["body"]["model"], "openai/gpt-oss-120b")
        self.assertEqual(result["answer"], "Connected.")

    def test_provider_bill_extraction_validates_response_and_preserves_fallback_fields(self):
        settings = {"enabled": True, "useAiParsing": True, "baseUrl": server.NOUS_BASE_URL, "apiKey": "nous-test-key",
                    "model": server.NOUS_MODEL, "chatPath": "/chat/completions", "timeoutMs": 1000, "maxTokens": 900, "extraHeaders": {}}
        response = {"choices": [{"message": {"content": json.dumps({"billType": "electricity", "provider": "North Utility",
                    "billingPeriodStart": "2026-01-01", "billingPeriodEnd": "2026-01-31", "dueDate": None,
                    "currency": "USD", "totalAmount": 123.45, "customer": {},
                    "charges": [{"description": "Energy", "amount": 120, "category": "consumption"}]})}}]}
        local = {"billType": "other", "provider": None, "billingPeriodStart": None, "billingPeriodEnd": None,
                 "dueDate": None, "currency": "USD", "totalAmount": None, "customer": {}, "charges": [], "extractionWarnings": []}
        with patch.object(server, "get_ai_settings", return_value=settings), patch.object(server.urllib.request, "urlopen", return_value=FakeResponse(response)):
            parsed = server.provider_extract_bill("North Utility energy charge", local)
        self.assertEqual(parsed["provider"], "North Utility")
        self.assertEqual(parsed["totalAmount"], 123.45)
        self.assertEqual(parsed["charges"][0]["category"], "consumption")
        self.assertIsNotNone(parsed["extractionWarnings"])


if __name__ == "__main__":
    unittest.main()
