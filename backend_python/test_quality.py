"""Synthetic grounding and tool evaluations. No real accounts, keys or model required."""

import io
import json
import os
import unittest
from unittest.mock import patch

os.environ.setdefault("SQLITE_PATH", ":memory:")

from backend_python import retrieval, server


def sample_bills():
    records = []
    for name, text in server.DEMO_BILLS:
        record, _ = server.analyze_bill("sample", name, text, records, demo=True)
        records.append(record)
    return records


class QualityTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {"LOCAL_EMBEDDING_MODEL": ""})
        env.start()
        self.addCleanup(env.stop)
        self.bills = sample_bills()
        self.mobile, self.clinic, self.may, self.june, self.internet = self.bills

    def ask(self, question, focus=None):
        return server.local_agent(self.bills, question, focus=focus)

    def assert_sources(self, response, *records):
        self.assertCountEqual([c["billId"] for c in response["citations"]], [r["id"] for r in records])

    def test_retrieval_top_hit(self):
        cases = [
            ("charged twice", self.june), ("cellphone", self.mobile), ("wifi", self.internet),
            ("doctor", self.clinic), ("laboratory diagnostics", self.clinic),
            ("insurance credit", self.clinic), ("recurring streaming", self.mobile),
            ("router rental", self.internet), ("delayed penalty", self.internet),
        ]
        for question, expected in cases:
            with self.subTest(question=question):
                hit = server.retrieve(self.bills, question, 1)[0]
                self.assertEqual(hit["billId"], expected["id"])
                self.assertFalse(hit["dense"])
        self.assertEqual(server.retrieve(self.bills, "unrelatedxyz"), [])

    def test_long_statement_tail_is_searchable(self):
        self.mobile["extractedText"] += " ordinary" * 1600 + "\nInterconnection adjustment"
        result = server.retrieve(self.bills, "Interconnection")[0]
        self.assertIn("Interconnection", result["content"])
        self.assertLessEqual(len(result["content"]), 1400)

    @patch.dict(os.environ, {"LOCAL_EMBEDDING_MODEL": "test", "LOCAL_EMBEDDING_PORT": "11434"})
    def test_dense_reorders_indexed_vectors_and_falls_back(self):
        def embed(request, timeout):
            self.assertEqual(request.full_url, "http://127.0.0.1:11434/v1/embeddings")
            self.assertIsNone(request.get_header("Authorization"))
            inputs = json.loads(request.data)["input"]
            rows = [{"index": i, "embedding": [2, 0] if i == 0 or "Insurance Credit" in text else [0, 1]}
                    for i, text in enumerate(inputs)]
            return io.BytesIO(json.dumps({"data": rows[::-1]}).encode())

        with patch.object(retrieval.LOCAL_HTTP, "open", side_effect=embed):
            hit = server.retrieve(self.bills, "reimbursement")[0]
            self.assertEqual(hit["billId"], self.clinic["id"])
            self.assertTrue(hit["dense"])
        for failure in (TimeoutError(), io.BytesIO(b'{"data":[]}'), io.BytesIO(b'bad json')):
            with patch.object(retrieval.LOCAL_HTTP, "open", side_effect=[failure]):
                hit = server.retrieve(self.bills, "charged twice")[0]
                self.assertFalse(hit["dense"])
                self.assertEqual(hit["billId"], self.june["id"])

    def test_demo_reconciles_and_preserves_signed_credits(self):
        for record in self.bills:
            self.assertEqual(record["totalAmount"], record["analysis"]["summary"]["computed"])
        self.assertEqual(self.clinic["charges"][-1]["amount"], -300)
        self.assertEqual(self.internet["charges"][-1]["amount"], -100)
        for suffix in ("-INR 12.50", "INR -12.50", "-$12.50", "(12.50)", "12.50 CR"):
            self.assertEqual(server.amount_from_line("Discount " + suffix), ("Discount", -12.5))
        self.assertIsNone(server.parse_bill_text("No data here")["totalAmount"])
        self.assertEqual(server.parse_bill_text("Taxes $12.00")["charges"][0]["category"], "tax")

    def test_spending_and_sources(self):
        response = self.ask("Summarize my total spending and highest bills")
        self.assertIn("₹5,804.28", response["answer"])
        self.assertIn("₹1,650.00", response["answer"])
        self.assert_sources(response, *self.bills)
        self.assert_sources(self.ask("total mobile spending"), self.mobile)

    def test_category_totals_and_tool_agree(self):
        response = self.ask("How much did I spend on fees and taxes across all bills?")
        self.assertIn("₹983.28", response["answer"])
        self.assertNotIn("5,804", response["answer"])
        self.assert_sources(response, self.mobile, self.may, self.june, self.internet)
        for term, total in (("fees", "₹325.00"), ("taxes", "₹658.28"), ("electricity fees", "₹225.00")):
            self.assertIn(total, self.ask(f"How much did I spend on {term}?")["answer"])
        result, used = server.run_agent_tool("get_spending_summary", response["trace"][-1]["input"], self.bills)
        self.assertEqual(result["summary"], [{"total": 983.28, "currency": "INR", "billCount": 4}])
        self.assertNotIn(self.clinic["id"], used)
        for invalid in ([], ["bogus"], "tax"):
            result, used = server.run_agent_tool("get_spending_summary", {"categories": invalid}, self.bills)
            self.assertIn("error", result)
            self.assertFalse(used)

    def test_named_line_does_not_include_unrelated_fees(self):
        response = self.ask("How much did I spend on late fees?")
        self.assertIn("₹100.00", response["answer"])
        self.assert_sources(response, self.internet)
        response = self.ask("What is the service fee?", self.june)
        self.assertIn("₹150.00", response["answer"])
        self.assert_sources(response, self.june)

    def test_itemized_summary_skips_missing_values_and_keeps_currencies(self):
        self.may["currency"] = "USD"
        self.internet["charges"][-2]["amount"] = None
        response = self.ask("total fees")
        self.assertIn("$75.00 USD", response["answer"])
        self.assertIn("₹150.00 INR", response["answer"])
        self.assert_sources(response, self.may, self.june)

    def test_comparison_reconciles_and_cites_both_periods(self):
        response = self.ask("Compare my electricity bills and explain what changed")
        self.assertEqual(response["answer"].count("₹250.00"), 1)
        for value in ("17.9%", "Service Fee +₹75.00", "Energy Charges +₹130.00", "+₹30.00", "+₹15.00"):
            self.assertIn(value, response["answer"])
        self.assert_sources(response, self.june, self.may)
        self.assertEqual(self.ask("Why is this bill higher or lower than last cycle?", self.june)["answer"], response["answer"])
        self.assertFalse(self.ask("Compare this bill", self.may)["citations"])

    def test_comparison_rejects_later_same_undated_and_unrelated_statements(self):
        for overrides in ({"billingPeriodEnd": "2026-07-31"}, {"billingPeriodEnd": "2026-06-30"},
                          {"billingPeriodEnd": None}, {"customer": {}}, {"demo": False},
                          {"currency": "USD"}, {"provider": "Other"}):
            prior = {**self.may, **overrides}
            self.assertIsNone(server.find_previous(self.june, [prior]))
            result, _ = server.run_agent_tool("compare_bills", {"billId": self.june["id"], "previousId": prior["id"]},
                                              [prior, self.june])
            self.assertIn("error", result)

    def test_focused_questions(self):
        response = self.ask("Break down all taxes and fees simply", self.june)
        for amount in ("₹355.00", "₹150.00", "₹205.00"):
            self.assertIn(amount, response["answer"])
        self.assert_sources(response, self.june)
        response = self.ask("Which charges look suspicious or disputable?", self.june)
        self.assertIn("Possible duplicate charge", response["answer"])
        self.assert_sources(response, self.june)
        self.assert_sources(self.ask("Which duplicate or unusual charges should I dispute?"), self.june, self.internet)

    @patch.object(server, "get_ai_settings", return_value={"enabled": False})
    def test_demo_and_personal_spending_are_separate(self, _settings):
        records = self.bills + [{**self.mobile, "id": "personal", "demo": False}]
        response = server.answer_question({"question": "total spending"}, records)
        self.assert_sources(response, records[-1])
        response = server.answer_question({"question": "demo spending"}, records)
        self.assert_sources(response, *self.bills)
        with self.assertRaises(server.Problem):
            server.answer_question({"question": "  "}, records, self.may)

    def test_provider_follows_tools_and_grounded_sources(self):
        calls = []

        def respond(request, timeout):
            body = json.loads(request.data)
            calls.append(body)
            if len(calls) == 1:
                self.assertIn(self.june["id"], body["messages"][0]["content"])
                tool = "get_bill_details"
                args = {"billId": self.june["id"]}
            elif len(calls) == 2:
                result = json.loads(body["messages"][-1]["content"])
                self.assertEqual(result["totalAmount"], 1650)
                tool = "get_spending_summary"
                args = {"billId": result["billId"], "categories": ["fee", "tax"]}
            else:
                result = json.loads(body["messages"][-1]["content"])
                self.assertEqual(result["summary"][0]["total"], 355)
                source = result["sources"][self.june["id"]]
                message = {"content": f"INR 355 [{source}]"}
                return io.BytesIO(json.dumps({"choices": [{"message": message}]}).encode())
            message = {"role": "assistant", "tool_calls": [{"id": str(len(calls)), "type": "function",
                       "function": {"name": tool, "arguments": json.dumps(args)}}]}
            return io.BytesIO(json.dumps({"choices": [{"message": message}]}).encode())

        settings = {"enabled": True, "baseUrl": "http://127.0.0.1:11434/v1", "model": "test"}
        with patch.object(retrieval.LOCAL_HTTP, "open", side_effect=respond):
            response = server.provider_chat("Electricity fees and taxes", [], self.bills, self.june, settings)
        self.assertEqual(response["engine"], "provider-agent")
        self.assertEqual([t["tool"] for t in response["trace"]], ["search_bills", "get_bill_details", "get_spending_summary"])
        self.assert_sources(response, self.june)

    def test_provider_failure_or_unknown_source_uses_local_answer(self):
        settings = {"enabled": True, "baseUrl": "http://127.0.0.1:11434/v1", "model": "test"}
        for failure in (TimeoutError(), io.BytesIO(b'{"choices":[{"message":{"content":"[B-fake]"}}]}'), io.BytesIO(b'null')):
            with patch.object(server, "get_ai_settings", return_value=settings), patch.object(
                    retrieval.LOCAL_HTTP, "open", side_effect=[failure]):
                response = server.answer_question({"question": "total fees"}, self.bills)
                self.assertEqual(response["engine"], "local-rag")
                self.assertIn("₹325.00", response["answer"])

    @patch.dict(os.environ, {"AI_BASE_URL": "http://127.0.0.1:11434/v1", "AI_MODEL": "local-test",
                             "NOUS_API_KEY": "synthetic-remote-key", "AI_API_KEY": ""})
    def test_explicit_local_model_works_without_a_key(self):
        settings = server.default_ai_settings()
        self.assertTrue(server.ai_ready(settings))
        self.assertEqual(settings["apiKey"], "")


class ChatRoutes(unittest.TestCase):
    """Exercise the real request handler and SQLite store without opening a port."""

    def setUp(self):
        store = server.Store(":memory:")
        self.addCleanup(store.db.close)
        for replacement in (patch.object(server, "STORE", store),
                            patch.object(server, "get_ai_settings", return_value={"enabled": False}),
                            patch.dict(os.environ, {"LOCAL_EMBEDDING_MODEL": ""}),
                            patch.object(server.Handler, "log_message")):
            replacement.start()
            self.addCleanup(replacement.stop)
        self.cookie = ""

    def makefile(self, *args):
        return io.BytesIO(self.request)

    def sendall(self, data):
        self.response.extend(data)

    def call(self, path, body=None, status=200):
        data = json.dumps(body).encode() if body is not None else b""
        method = "POST" if body is not None else "GET"
        self.request = (f"{method} /api/{path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n"
                        f"Cookie: {self.cookie}\r\nContent-Type: application/json\r\n"
                        f"Content-Length: {len(data)}\r\n\r\n").encode() + data
        self.response = bytearray()
        server.Handler(self, ("127.0.0.1", 0), None)
        headers, result = self.response.split(b"\r\n\r\n", 1)
        self.assertEqual(int(headers.split()[1]), status)
        for line in headers.decode().splitlines():
            if line.startswith("Set-Cookie: "):
                self.cookie = line[12:].split(";")[0]
        return json.loads(result)

    def test_guest_global_and_focused_chat(self):
        self.call("auth/guest", {"demo": True}, 201)
        records = self.call("bills")
        self.assertEqual(len(records), 5)
        current = next(b for b in records if b["totalAmount"] == 1650)
        previous = next(b for b in records if b["totalAmount"] == 1400)
        query = {"question": "How much did I spend on fees and taxes across all bills?"}
        self.assertIn("₹983.28", self.call("ai/chat", query)["answer"])
        path = f"bills/{current['id']}/chat"
        result = self.call(path, {"question": "Why is this bill higher or lower than last cycle?"})
        self.assertEqual(result["engine"], "local-rag")
        self.assertIn("₹250.00", result["answer"])
        self.assertEqual(len(result["citations"]), 2)
        self.call(path, {"question": ""}, 400)
        self.call(f"bills/{previous['id']}/compare", {"previousId": current["id"]}, 400)
        record = self.call("bills/text", {"text": "Provider: Example\nService Fee USD 42.00\nTotal Due USD 42.00"}, 201)
        personal = self.call("ai/chat", query)
        self.assertIn("$42.00", personal["answer"])
        self.assertEqual([r["billId"] for r in personal["citations"]], [record["id"]])
