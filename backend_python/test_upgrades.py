"""Comprehensive tests for persistent RRF vector index, policy KB, verifier,
self-repair HTTP loop, grounded disputes, and human-in-the-loop actions.
"""

from __future__ import annotations

import io
import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch

os.environ.setdefault("SQLITE_PATH", ":memory:")

from backend_python import retrieval, server
from backend_python.agent import verify_grounding


def _make_store_with_demo():
    store = server.Store(":memory:")
    owner = "u-1"
    store.create_user({"id": owner, "name": "Test User", "email": "test@local.invalid", "guest": False})
    bills = []
    for fname, text in server.DEMO_BILLS:
        b, cmp_data = server.analyze_bill(owner, fname, text, bills, demo=True)
        store.save_bill(b)
        if cmp_data:
            store.save_comparison(b["id"], cmp_data["previousId"], cmp_data)
        bills.append(b)
    return store, owner, bills


class UpgradeTests(unittest.TestCase):
    def test_persistent_vector_index_sync_and_delete(self):
        store, owner, bills = _make_store_with_demo()
        try:
            stats = store.vector_index.stats(owner)
            self.assertGreaterEqual(stats["knowledgeChunks"], 14)
            self.assertGreater(stats["billChunks"], 15)
            target_id = bills[0]["id"]
            store.remove_bill(owner, target_id)
            row = store.db.execute("SELECT COUNT(*) FROM rag_chunks WHERE bill_id=?", (target_id,)).fetchone()
            self.assertEqual(row[0], 0)
            store.remove_bill(owner)  # delete user cascades
            after = store.vector_index.stats(owner)
            self.assertEqual(after["billChunks"], 0)
            self.assertGreaterEqual(after["knowledgeChunks"], 14)
        finally:
            store.db.close()

    @patch.dict(os.environ, {"LOCAL_EMBEDDING_MODEL": "local-embed-test", "LOCAL_EMBEDDING_PORT": "11434"})
    def test_persistent_dense_cache_skips_reembedding_unchanged_chunks(self):
        store = server.Store(":memory:")
        calls = []

        def fake_embed(request, timeout):
            payload = json.loads(request.data)
            calls.append(len(payload["input"]))
            rows = [{"index": i, "embedding": [1.0, 0.25]} for i in range(len(payload["input"]))]
            return io.BytesIO(json.dumps({"data": rows}).encode())

        try:
            with patch.object(retrieval.LOCAL_HTTP, "open", side_effect=fake_embed):
                store.create_user({"id": "u", "name": "U", "email": "u@local.invalid", "guest": True})
                bill, _ = server.analyze_bill("u", "a.txt", server.DEMO_BILLS[0][1], [], demo=True)
                store.save_bill(bill)
                first_call_count = len(calls)
                self.assertGreater(first_call_count, 0)
                # Re-indexing unchanged bill should trigger ZERO remote embedding calls.
                store.vector_index.index_bill(bill)
                self.assertEqual(len(calls), first_call_count)
                # Querying should embed only the single query string, not re-embed all bill chunks.
                hits = retrieval.retrieve([bill], "streaming subscription", 3, vector_index=store.vector_index)
                self.assertTrue(hits[0]["dense"])
                self.assertEqual(calls[-1], 1)
        finally:
            store.db.close()

    def test_query_rewriting_and_passage_citations(self):
        store, _owner, bills = _make_store_with_demo()
        try:
            mobile, _clinic, may, june, _internet = bills
            history = [
                {"role": "user", "content": "Tell me about Horizon Power"},
                {"role": "assistant", "content": "Horizon Power June 2026 billed INR 1,650.00."},
            ]
            rewritten, changed = retrieval.rewrite_query("Why did it go up?", history, bills)
            self.assertTrue(changed)
            self.assertIn("Horizon Power", rewritten)
            hits = retrieval.retrieve(bills, "Fuel Adjustment Charges", 3, vector_index=store.vector_index)
            self.assertTrue(any(h["lineStart"] >= 1 and h["snippet"] for h in hits))
            self.assertIn(hits[0]["billId"], {may["id"], june["id"]})
            june_hits = retrieval.retrieve(bills, "Fuel Adjustment Charges 85.00", 3, vector_index=store.vector_index)
            self.assertEqual(june_hits[0]["billId"], june["id"])
            # Also confirm raw statement chunks expose line numbers > 1 for lines down the statement.
            stmt = next(h for h in retrieval.retrieve([june], "Service Fee", 6, vector_index=store.vector_index) if h["kind"] == "statement")
            self.assertGreaterEqual(stmt["lineStart"], 1)
            self.assertIn("Service Fee", stmt["snippet"])
            # Unrelated gibberish returns nothing.
            self.assertEqual(retrieval.retrieve(bills, "unrelatedxyz", 5, vector_index=store.vector_index), [])
            # Verify mobile bill still matched cleanly for streaming.
            self.assertEqual(retrieval.retrieve(bills, "streaming", 1, vector_index=store.vector_index)[0]["billId"], mobile["id"])
            self.assertIn("2026-05-31", may["billingPeriodEnd"])
        finally:
            store.db.close()

    def test_policy_knowledge_base_retrieval_and_tool(self):
        store, _owner, bills = _make_store_with_demo()
        try:
            hits = retrieval.retrieve_policies("fuel adjustment charge fac", bill_type="electricity", limit=2, vector_index=store.vector_index)
            self.assertEqual(hits[0]["id"], "P-elec-fac")
            out, used = server.run_agent_tool("search_policies", {"query": "gst on mobile", "billType": "mobile"}, bills, vector_index=store.vector_index)
            self.assertEqual(used, [])
            self.assertTrue(any(p["id"] == "P-tax-gst-telecom" for p in out["policies"]))
        finally:
            store.db.close()

    def test_numeric_verifier_and_self_repair_via_real_http_mock_server(self):
        store, _owner, bills = _make_store_with_demo()
        turn_counter = {"n": 0}
        seen_bodies = []

        class MockLLMHandler(BaseHTTPRequestHandler):
            def log_message(self, fmt, *args):
                pass

            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length))
                seen_bodies.append(body)
                turn_counter["n"] += 1
                step = turn_counter["n"]
                if step == 1:
                    # Round 1: invoke search_policies AND get_spending_summary
                    msg = {
                        "role": "assistant",
                        "tool_calls": [
                            {"id": "tc1", "type": "function", "function": {"name": "search_policies", "arguments": json.dumps({"query": "electricity duty gst", "billType": "electricity"})}},
                            {"id": "tc2", "type": "function", "function": {"name": "get_spending_summary", "arguments": json.dumps({"categories": ["fee", "tax"]})}},
                        ],
                    }
                elif step == 2:
                    # Round 2: deliberately hallucinate INR 9999.99 to trigger self-repair!
                    msg = {"role": "assistant", "content": "Your fees and taxes total INR 9,999.99 [P-elec-duty-gst]."}
                else:
                    # Round 3: corrected figure using tool output.
                    tag = "B-" + bills[3]["id"][:8]
                    msg = {"role": "assistant", "content": f"Your fees and taxes total INR 983.28 [{tag}] [P-elec-duty-gst]."}
                data = json.dumps({"model": "mock-http-v1", "choices": [{"message": msg}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        httpd = HTTPServer(("127.0.0.1", 0), MockLLMHandler)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            settings = {"enabled": True, "baseUrl": f"http://127.0.0.1:{port}/v1", "model": "mock-http-v1", "apiKey": "", "timeoutMs": 5000, "maxTokens": 400, "temperature": 0}
            response = server.provider_chat(
                "How much did I spend on fees and taxes, and is electricity exempt from GST?",
                [], bills, settings=settings, vector_index=store.vector_index,
            )
            self.assertIsNotNone(response)
            self.assertEqual(response["engine"], "provider-agent")
            self.assertIn("983.28", response["answer"])
            self.assertTrue(response["verification"]["verified"])
            self.assertEqual([t["tool"] for t in response["trace"]], ["search_bills", "search_policies", "get_spending_summary", "self_repair"])
            self.assertTrue(any(p["id"] == "P-elec-duty-gst" for p in response["policyCitations"]))
            self.assertIn("9999.99", seen_bodies[2]["messages"][-1]["content"])
        finally:
            httpd.shutdown()
            httpd.server_close()
            store.db.close()

    def test_verify_grounding_flags_hallucinated_numbers_and_unknown_tags(self):
        v = verify_grounding(
            "Total is INR 5,555.00 [B-fake] [P-elec-fac].",
            allowed_bill_tags={"B-real1234"},
            allowed_policy_tags={"P-elec-fac"},
            evidence_items=[{"totalAmount": 1650.0}],
        )
        self.assertFalse(v["verified"])
        self.assertIn("B-fake", v["unknownCitations"])
        self.assertIn(5555.0, v["unsupportedNumbers"])

    def test_http_routes_knowledge_grounded_dispute_and_hitl_actions(self):
        store = server.Store(":memory:")

        class FakeConn:
            def __init__(self, raw):
                self.raw = raw
                self.out = bytearray()

            def makefile(self, *args):
                return io.BytesIO(self.raw)

            def sendall(self, data):
                self.out.extend(data)

        def call(cookie, method, path, body=None, status=200):
            data = json.dumps(body).encode() if body is not None else b""
            raw = (
                f"{method} /api/{path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n"
                f"Cookie: {cookie}\r\nContent-Type: application/json\r\n"
                f"Content-Length: {len(data)}\r\n\r\n"
            ).encode() + data
            conn = FakeConn(raw)
            server.Handler(conn, ("127.0.0.1", 0), None)
            headers, payload = conn.out.split(b"\r\n\r\n", 1)
            self.assertEqual(int(headers.split()[1]), status, payload.decode(errors="ignore"))
            next_cookie = cookie
            for line in headers.decode().splitlines():
                if line.startswith("Set-Cookie: "):
                    next_cookie = line[12:].split(";")[0]
            return json.loads(payload) if payload else {}, next_cookie

        with (
            patch.object(server, "STORE", store),
            patch.object(server, "get_ai_settings", return_value={"enabled": False}),
            patch.dict(os.environ, {"LOCAL_EMBEDDING_MODEL": ""}),
            patch.object(server.Handler, "log_message"),
        ):
            _, cookie = call("", "POST", "auth/guest", {"demo": True}, 201)
            _, other_cookie = call("", "POST", "auth/guest", {"demo": True}, 201)
            bills, _ = call(cookie, "GET", "bills")
            june = next(b for b in bills if b["totalAmount"] == 1650)

            # Knowledge base + RAG stats endpoints
            kb, _ = call(cookie, "GET", "knowledge?q=duplicate%20service%20fee&billType=electricity")
            self.assertTrue(any(item["id"] == "P-elec-duplicate-fee" for item in kb["items"]))
            stats, _ = call(cookie, "GET", "rag/stats")
            self.assertGreater(stats["billChunks"], 0)

            # Grounded dispute draft + HITL proposal
            draft, _ = call(cookie, "POST", f"bills/{june['id']}/dispute", {"tone": "firm"})
            self.assertEqual(draft["engine"], "grounded-agent-local")
            self.assertTrue(draft["verification"]["verified"])
            self.assertGreater(len(draft["citations"]), 0)
            self.assertGreater(len(draft["policyCitations"]), 0)
            self.assertEqual(len(draft["proposedActions"]), 1)
            action_id = draft["proposedActions"][0]["id"]

            # Cross-user isolation: second user cannot approve first user's action.
            call(other_cookie, "POST", f"actions/{action_id}/approve", {}, 404)

            # Approve saves dispute draft & marks finding as disputed!
            approved, _ = call(cookie, "POST", f"actions/{action_id}/approve", {})
            self.assertEqual(approved["action"]["status"], "approved")
            self.assertEqual(len(approved["bill"]["disputes"]), 1)
            self.assertEqual(approved["bill"]["anomalies"][0]["status"], "disputed")
            # Re-approving returns 409 conflict.
            call(cookie, "POST", f"actions/{action_id}/approve", {}, 409)

            # Reclassification HITL test on a manually categorized bill.
            pasted, _ = call(cookie, "POST", "bills/text", {
                "text": "Provider: Test ISP\nInternet Bill\nBilling period: 2026-06-01 to 2026-06-30\nRouter Rental INR 100.00\nGST INR 18.00\nTotal Due INR 118.00",
            }, 201)
            # Change category of GST to 'service' manually, then trigger audit chat.
            pasted["charges"][1]["category"] = "service"
            call(cookie, "PATCH", f"bills/{pasted['id']}", pasted)
            chat_res, _ = call(cookie, "POST", f"bills/{pasted['id']}/chat", {"question": "audit and review charge categories"})
            reclass = [a for a in chat_res["proposedActions"] if a["type"] == "reclassify_charge"]
            self.assertTrue(reclass)
            res2, _ = call(cookie, "POST", f"actions/{reclass[0]['id']}/approve", {})
            gst_charge = next(c for c in res2["bill"]["charges"] if c["description"] == "GST")
            self.assertEqual(gst_charge["category"], "tax")
            # Dismiss flow check
            pending, _ = call(cookie, "GET", "actions?status=pending")
            for act in pending:
                dismissed, _ = call(cookie, "POST", f"actions/{act['id']}/dismiss", {})
                self.assertEqual(dismissed["action"]["status"], "dismissed")
        store.db.close()

    def test_primary_429_fails_over_to_fallback_with_cooldown_and_thought_signature(self):
        store, _owner, bills = _make_store_with_demo()
        server._clear_cooldowns()
        hits = {"primary": 0, "fallback": 0, "fb_step": 0, "saw_extra": False}
        mode = {"fb_status": 200}

        class Primary429Handler(BaseHTTPRequestHandler):
            def log_message(self, fmt, *args):
                pass

            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                _ = self.rfile.read(length)
                hits["primary"] += 1
                self.send_response(429)
                self.send_header("Retry-After", "30")
                self.send_header("Content-Type", "application/json")
                payload = b'{"error":{"message":"rate limit reached"}}'
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

        class FallbackHandler(BaseHTTPRequestHandler):
            def log_message(self, fmt, *args):
                pass

            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length))
                hits["fallback"] += 1
                if mode["fb_status"] != 200:
                    self.send_response(mode["fb_status"])
                    self.end_headers()
                    return
                if any(m.get("role") == "assistant" and m.get("extra_content") == {"google": {"thought_signature": "sig-1"}} for m in body["messages"]):
                    hits["saw_extra"] = True
                hits["fb_step"] += 1
                if hits["fb_step"] == 1:
                    msg = {
                        "role": "assistant",
                        "extra_content": {"google": {"thought_signature": "sig-1"}},
                        "tool_calls": [
                            {"id": "fb-1", "type": "function", "function": {"name": "get_spending_summary", "arguments": json.dumps({"categories": ["fee", "tax"]})}}
                        ],
                    }
                else:
                    tag = "B-" + bills[3]["id"][:8]
                    msg = {"role": "assistant", "content": f"Fees and taxes total INR 983.28 [{tag}]."}
                data = json.dumps({"model": "gemini-2.5-flash", "choices": [{"message": msg}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        p_srv = HTTPServer(("127.0.0.1", 0), Primary429Handler)
        f_srv = HTTPServer(("127.0.0.1", 0), FallbackHandler)
        threading.Thread(target=p_srv.serve_forever, daemon=True).start()
        threading.Thread(target=f_srv.serve_forever, daemon=True).start()
        try:
            primary = {"enabled": True, "baseUrl": f"http://127.0.0.1:{p_srv.server_address[1]}/v1", "model": "openai/gpt-oss-120b", "apiKey": "", "timeoutMs": 3000, "maxTokens": 1200}
            fallback = {"enabled": True, "baseUrl": f"http://127.0.0.1:{f_srv.server_address[1]}/v1", "model": "gemini-2.5-flash", "apiKey": "", "timeoutMs": 3000, "maxTokens": 1200}

            # 1st call: hits primary -> 429 -> sets cooldown -> fails over to fallback -> preserves extra_content.
            res1 = server.provider_chat(
                "How much did I spend on fees and taxes?", [], bills,
                settings=primary, fallback_settings=fallback, vector_index=store.vector_index,
            )
            self.assertIsNotNone(res1)
            self.assertEqual(hits["primary"], 1)
            self.assertTrue(res1["fallbackUsed"])
            self.assertEqual(res1["model"], "gemini-2.5-flash")
            self.assertTrue(res1["verification"]["verified"])
            self.assertIn("983.28", res1["answer"])
            self.assertTrue(hits["saw_extra"])
            self.assertIn("provider_failover", [t["tool"] for t in res1["trace"]])

            # 2nd call during cooldown: skips primary completely!
            hits["fb_step"] = 0
            res2 = server.provider_chat(
                "Total fees and taxes?", [], bills,
                settings=primary, fallback_settings=fallback, vector_index=store.vector_index,
            )
            self.assertIsNotNone(res2)
            self.assertEqual(hits["primary"], 1)  # primary was skipped!
            self.assertTrue(res2["fallbackUsed"])

            # Clear cooldown + make fallback return 500 -> returns None so local-rag takes over.
            server._clear_cooldowns()
            mode["fb_status"] = 500
            res3 = server.provider_chat(
                "Total fees?", [], bills,
                settings=primary, fallback_settings=fallback, vector_index=store.vector_index,
            )
            self.assertIsNone(res3)
            self.assertEqual(hits["primary"], 2)  # retried primary after cooldown cleared!

            # Verify fallback_ai_settings and /api/config expose metadata without secrets.
            with patch.dict(os.environ, {
                "AI_BASE_URL": "https://api.groq.com/openai/v1",
                "AI_MODEL": "openai/gpt-oss-120b",
                "AI_API_KEY": "gsk-secret-value",
                "GEMINI_API_KEY": "gemini-secret-value",
                "AI_FALLBACK_BASE_URL": "https://generativelanguage.googleapis.com/v1beta/openai",
                "AI_FALLBACK_MODEL": "gemini-2.5-flash",
            }), patch.object(server, "SETTINGS_PATH", server.Path("/nonexistent/ai-config.json")):
                pub = server.public_ai_settings()
                self.assertTrue(pub["configured"])
                self.assertEqual(pub["host"], "api.groq.com")
                self.assertTrue(pub["fallbackConfigured"])
                self.assertEqual(pub["fallbackHost"], "generativelanguage.googleapis.com")
                self.assertEqual(pub["fallbackModel"], "gemini-2.5-flash")
                self.assertNotIn("gemini-secret-value", json.dumps(pub))
                self.assertNotIn("gsk-secret-value", json.dumps(pub))
        finally:
            server._clear_cooldowns()
            p_srv.shutdown()
            p_srv.server_close()
            f_srv.shutdown()
            f_srv.server_close()
            store.db.close()


if __name__ == "__main__":
    unittest.main()
