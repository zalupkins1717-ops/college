import http.client
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import tempfile
import threading
import unittest
import uuid
from unittest.mock import patch

if __package__:
    from . import app, calculations, storage
else:
    import app, calculations, storage


class HistoryAPI(unittest.TestCase):
    pages_origin = "https://zalupkins1717-ops.github.io"

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        base = Path(cls.tmp.name)
        cls.db_file = base / "private" / "history.sqlite3"
        cls.dist = base / "dist"
        cls.dist.mkdir()
        (cls.dist / "index.html").write_text('<html><head><script type="module" src="test.js"></script></head></html>')
        (cls.dist / "test.js").write_text("export const ready = true")
        cls.silent = patch.object(app.Handler, "log_message", lambda *ignored: None)
        cls.silent.start()
        cls.start_server()

    @classmethod
    def start_server(cls):
        cls.server = app.make_server(cls.db_file, cls.dist, 0, frontend_origin=cls.pages_origin,
                                     database_url=os.getenv("MERA_TEST_POSTGRES_URL"))
        cls.server_thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.server_thread.start()

    @classmethod
    def stop_server(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.server_thread.join()

    @classmethod
    def tearDownClass(cls):
        cls.stop_server()
        cls.silent.stop()
        cls.tmp.cleanup()

    def call(self, method, path, cookie=None, data=None, **headers):
        port = self.server.server_address[1]
        if cookie:
            headers["Cookie"] = cookie
        if method in {"POST", "DELETE"}:
            headers.setdefault("Origin", f"http://127.0.0.1:{port}")
        if data is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(data).encode()
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            connection.request(method, path, data, headers)
            response = connection.getresponse()
            return response.status, response.read(), response.headers
        finally:
            connection.close()

    def session(self):
        status, _, headers = self.call("GET", "/api/session")
        self.assertEqual(status, 204)
        cookie = headers["Set-Cookie"]
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Strict", cookie)
        return cookie.split(";", 1)[0]

    def entry(self, key="partial"):
        return {"calculatorId": key, "inputs": {"expression": "x^2*y + sin(z)", "axis": "x"},
                "title": "Частная производная", "summary": "∂f/∂x ≈ 12", "unit": "",
                "details": ["x = 2, y = 3, z = 0"], "numericalResult": {"value": 12}}

    def rows(self, cookie):
        status, data, _ = self.call("GET", "/api/history", cookie)
        self.assertEqual(status, 200)
        return json.loads(data)

    def calculate(self, cookie, method, inputs, request_id=None):
        data = {"requestId": request_id or str(uuid.uuid4()), "calculatorId": method, "inputs": inputs}
        status, body, _ = self.call("POST", "/api/calculate", cookie, data)
        return status, json.loads(body)

    def test_calculates_and_stores_every_method(self):
        cookie = self.session()
        root_inputs = {"expression": "x^2-2", "a": "1", "b": "2", "x0": "1.5",
                       "epsilon": "1e-8", "maxIterations": "80"}
        inputs = {
            "area": {"a": "2", "b": "3", "ea": "0.1", "eb": "0.2", "unit": "см", "tolerance": "5"},
            "errors": {"exact": "20", "approx": "21"},
            "rounding": {"x": "1.515", "digits": "2"},
            "operations": {"a": "2", "b": "3", "ea": "0.1", "eb": "0.2", "operation": "×"},
            "cancellation": {"a": "3", "b": "2", "ea": "0.1", "eb": "0.2"},
            "derivative": {"expression": "x^2", "x": "3"},
            "partial": {"expression": "x*y", "axis": "x", "x": "1", "y": "2", "z": "0"},
            "plot": {"expression": "x^2", "min": "-2", "max": "2"},
            "continuity": {"expression": "1/x", "a": "-2", "b": "2", "h": "0.3", "epsilon": "1e-5"},
            **{name: {"system": "4x+y+z=6\nx+5y+z=7\nx+y+6z=8", "epsilon": "1e-4", "maxIterations": "1000"}
               for name in ("gauss", "jacobi", "seidel", "compare")},
            **{name: {"points": "0 1\n1 2\n2 4", "target": "1.5"}
               for name in ("lagrange", "newton-interpolation", "spline")},
            **{name: {"points": "0 1\n1 2\n2 4", "target": "3"}
               for name in ("linear", "polynomial", "exponential")},
            **{name: root_inputs for name in ("bisection", "chord", "newton")},
        }
        for method, fields in inputs.items():
            with self.subTest(method=method):
                status, output = self.calculate(cookie, method, fields)
                self.assertEqual(status, 201, output)
                result, entry = output["result"], output["entry"]
                self.assertEqual((entry["calculatorId"], entry["inputs"]), (method, fields))
                status, body, _ = self.call("GET", "/api/history/" + entry["id"], cookie)
                self.assertEqual(status, 200)
                self.assertEqual(json.loads(body)["savedResult"], result)
                if method in ("bisection", "chord", "newton"):
                    self.assertAlmostEqual(result["root"], 2**0.5, places=6)
                    self.assertEqual(entry["numericalResult"]["value"], result["root"])
                if method == "plot":
                    self.assertTrue(result["segments"])
                    self.assertNotIn("numericalResult", entry)
        status, compact, _ = self.call("GET", "/api/history?view=summary", cookie)
        self.assertEqual(status, 200)
        summaries = json.loads(compact)
        self.assertEqual(len(summaries), len(inputs))
        self.assertNotIn(b'"solutions"', compact)
        self.assertNotIn(b'"segments"', compact)
        self.assertNotIn(b'"savedResult"', compact)
        self.assertAlmostEqual(next(e for e in summaries if e["calculatorId"] == "derivative")["numericalResult"]["value"], 6)
        self.assertGreater(len(self.call("GET", "/api/history", cookie)[1]), len(compact))

    def test_retry_conflict_and_unique_ids_per_session(self):
        a, b = self.session(), self.session()
        rid = str(uuid.uuid4())
        values = {"expression": "x^2", "x": "3"}
        with ThreadPoolExecutor(max_workers=4) as workers:
            responses = list(workers.map(lambda _: self.calculate(a, "derivative", values, rid), range(7)))
        original = responses[0]
        self.assertEqual(original[0], 201)
        self.assertTrue(all(answer == original for answer in responses))
        self.assertEqual(len(self.rows(a)), 1)
        self.stop_server()
        self.start_server()
        self.assertEqual(self.calculate(a, "derivative", dict(reversed(list(values.items()))), rid), original)
        self.assertEqual(self.calculate(a, "derivative", {**values, "x": "5"}, rid)[0], 409)
        self.assertEqual(self.calculate(b, "derivative", values, rid)[0], 201)
        path = "/api/history/" + original[1]["entry"]["id"]
        self.assertEqual(self.call("GET", path, b)[0], 404)
        self.assertEqual(self.call("DELETE", path, a)[0], 204)
        self.assertEqual(self.call("GET", path, a)[0], 404)
        with self.server.database.session() as db:
            receipt = db.execute("SELECT 1 FROM calculation_receipts WHERE calculation_id=?",
                                 (original[1]["entry"]["id"],)).fetchone()
            self.assertIsNone(receipt)

    def test_calc_rejects_bad_input_without_writing(self):
        cookie = self.session()
        self.assertEqual(self.calculate(None, "derivative", {})[0], 401)
        self.assertEqual(self.calculate(cookie, "missing", {})[0], 422)
        self.assertEqual(self.calculate(cookie, "plot", {}, "bad-id")[0], 400)
        self.assertEqual(self.calculate(cookie, "derivative", {"expression": 3})[0], 400)
        self.assertEqual(self.calculate(cookie, "newton", {"expression": "("})[0], 422)
        status, _ = self.calculate(cookie, "derivative", {"z" + str(i): "x" * 4096 for i in range(20)})
        self.assertEqual(status, 413)
        self.assertEqual(self.rows(cookie), [])

    def test_interrupted_write_rolls_back_and_retries(self):
        cookie, request_id = self.session(), str(uuid.uuid4())
        original_execute = storage.Session.execute

        def fail_receipt(db, sql, params=()):
            if sql.startswith("INSERT INTO calculation_receipts"):
                raise self.server.database.error("temporary write failure")
            return original_execute(db, sql, params)

        values = {"expression": "x^2", "x": "3"}
        with patch.object(storage.Session, "execute", fail_receipt):
            self.assertEqual(self.calculate(cookie, "derivative", values, request_id)[0], 503)
        self.assertEqual(self.rows(cookie), [])
        self.assertEqual(self.calculate(cookie, "derivative", values, request_id)[0], 201)
        self.assertEqual(len(self.rows(cookie)), 1)

    def test_worker_timeout_limit_and_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            script = Path(folder) / "worker.cjs"
            script.write_text("process.stdin.resume()")
            engine = calculations.CalculationEngine(script)
            try:
                with patch.object(calculations, "ENGINE_TIMEOUT", 0.4):
                    with self.assertRaises(calculations.ApiError) as timeout:
                        engine.run("derivative", {})
                self.assertEqual(timeout.exception.status, 503)
                self.assertIsNone(engine.process)
                script.write_text("process.stdin.on('data', () => console.log('x'.repeat(1000)))")
                with patch.object(calculations, "MAX_ENGINE_OUTPUT", 100):
                    with self.assertRaises(calculations.ApiError) as too_large:
                        engine.run("derivative", {})
                self.assertEqual(too_large.exception.status, 503)
                self.assertIsNone(engine.process)
                engine.script = self.server.calculations.engine.script
                result = engine.run("derivative", {"expression": "x^2", "x": "3"})
                self.assertAlmostEqual(result["result"]["value"], 6)
                process = engine.process
            finally:
                engine.close()
            self.assertIsNotNone(process.poll())

    def test_records_survive_restart(self):
        cookie = self.session()
        graph = self.entry("plot")
        graph["numericalResult"] = {"segments": [[{"x": -1, "y": 3}], [{"x": 0.5, "y": 2}]]}
        self.assertEqual(self.call("POST", "/api/history", cookie, graph)[0], 201)
        self.stop_server()
        self.start_server()
        rows = self.rows(cookie)
        self.assertEqual(len(rows), 1)
        self.assertEqual({k: rows[0][k] for k in graph}, graph)
        self.assertIn("createdAt", rows[0])

    def test_legacy_curve_with_scalar_keeps_only_value_in_summary(self):
        cookie = self.session()
        graph = self.entry("plot")
        graph["numericalResult"] = {"segments": [[{"x": 1, "y": 2}]], "value": 2}
        self.assertEqual(self.call("POST", "/api/history", cookie, graph)[0], 201)
        status, data, _ = self.call("GET", "/api/history?view=summary", cookie)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data)[0]["numericalResult"], {"value": 2})
        self.assertEqual(self.rows(cookie)[0]["numericalResult"], graph["numericalResult"])

    def test_isolation_delete_and_clear(self):
        a, b = self.session(), self.session()
        self.assertNotEqual(a, b)
        for cookie in [a, b]:
            self.assertEqual(self.call("POST", "/api/history", cookie, self.entry())[0], 201)
        id_ = self.rows(a)[0]["id"]
        for cookie in [b, b]:
            self.assertEqual(self.call("DELETE", "/api/history/" + id_, cookie)[0], 204)
        self.assertEqual(self.rows(a)[0]["id"], id_)
        self.assertEqual(self.call("DELETE", "/api/history", b)[0], 204)
        self.assertEqual(self.rows(b), [])
        self.assertEqual(self.call("DELETE", "/api/history/" + id_, a)[0], 204)
        self.assertEqual(self.rows(a), [])

    def test_pages_all_saved_calculations_and_keeps_old_request_id(self):
        cookie, other = self.session(), self.session()
        inputs = {"expression": "x^2", "x": "3"}
        rid = str(uuid.uuid4())
        first = self.calculate(cookie, "derivative", inputs, rid)
        self.assertEqual(first[0], 201)
        for number in range(55):
            entry = self.entry()
            entry["inputs"]["x"] = str(number)
            self.assertEqual(self.call("POST", "/api/history", cookie, entry)[0], 201)

        status, first_page, _ = self.call("GET", "/api/history?view=summary", cookie)
        self.assertEqual(status, 200)
        page = json.loads(first_page)
        self.assertEqual([int(row["inputs"]["x"]) for row in page], list(range(54, 4, -1)))
        cursor = page[-1]["id"]
        next_url = "/api/history?view=summary&before=" + cursor
        status, second_page, _ = self.call("GET", next_url, cookie)
        self.assertEqual(status, 200)
        older = json.loads(second_page)
        self.assertEqual([int(row["inputs"]["x"]) for row in older[:-1]], list(range(4, -1, -1)))
        self.assertEqual(older[-1]["id"], first[1]["entry"]["id"])
        self.assertEqual(len({row["id"] for row in page + older}), 56)
        self.assertEqual(self.calculate(cookie, "derivative", inputs, rid), first)
        self.assertEqual(json.loads(self.call("GET", "/api/history?before=" + older[-1]["id"], cookie)[1]), [])

        self.assertEqual(self.calculate(other, "derivative", inputs)[0], 201)
        self.assertEqual(json.loads(self.call("GET", next_url, other)[1]), [])
        self.assertEqual(self.call("DELETE", "/api/history/" + cursor, cookie)[0], 204)
        self.assertEqual(json.loads(self.call("GET", next_url, cookie)[1]), [])
        self.assertEqual(len(self.rows(other)), 1)
        for bad in ("", "not-a-uuid", cursor + "&before=" + cursor):
            self.assertEqual(self.call("GET", "/api/history?before=" + bad, cookie)[0], 400)

    def test_validation_and_required_session(self):
        cookie = self.session()
        self.assertEqual(self.call("GET", "/api/history")[0], 401)
        self.assertEqual(self.call("POST", "/api/history", data=self.entry())[0], 401)
        self.assertEqual(self.call("GET", "/api/history", "mera_session=" + "x" * 43)[0], 401)
        self.assertEqual(self.call("POST", "/api/history", cookie, {"foo": 5})[0], 400)
        invalid = self.entry()
        invalid["numericalResult"] = {"value": float("inf")}
        self.assertEqual(self.call("POST", "/api/history", cookie, invalid)[0], 400)
        self.assertEqual(self.rows(cookie), [])

    def test_static_page_and_api_origin(self):
        status, html, _ = self.call("GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(html, (self.dist / "index.html").read_bytes())
        self.assertEqual(self.call("GET", "/test.js")[0], 200)
        self.assertEqual(self.call("GET", "/../private/history.sqlite3")[0], 404)
        self.assertEqual(self.call("GET", "/%2e%2e/private/history.sqlite3")[0], 404)
        cookie = self.session()
        self.assertEqual(self.call("POST", "/api/history", cookie, self.entry(), Origin="https://example.org")[0], 403)
        self.assertEqual(self.call("GET", "/api/history", cookie, Host="example.org")[0], 403)
        self.assertEqual(self.rows(cookie), [])

    def test_https_deployment_uses_configured_origin_and_secure_cookie(self):
        origin = "https://mera.example"
        with app.make_server(self.db_file, self.dist, 0, public_origin=origin,
                             database_url=os.getenv("MERA_TEST_POSTGRES_URL")) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with patch.object(self, "server", server):
                    status, _, headers = self.call("GET", "/api/session", Host="mera.example")
                    self.assertEqual(status, 204)
                    self.assertIn("; Secure", headers["Set-Cookie"])
                    cookie = headers["Set-Cookie"].split(";", 1)[0]
                    self.assertEqual(self.call("POST", "/api/history", cookie, self.entry(),
                                               Host="mera.example", Origin=origin)[0], 201)
                    self.assertEqual(self.call("POST", "/api/history", cookie, self.entry(),
                                               Host="mera.example", Origin="http://mera.example")[0], 403)
                    self.assertEqual(len(self.rows(cookie)), 1)
            finally:
                server.shutdown()
                thread.join()

    def test_pages_session_and_history(self):
        pages = {"Origin": self.pages_origin, "X-Mera-Client": "pages", "Sec-Fetch-Site": "cross-site"}
        cookie = self.session()
        status, body, headers = self.call("GET", "/api/session", cookie, **pages)
        self.assertEqual(status, 201)
        self.assertIsNone(headers.get("Set-Cookie"))
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(headers["Access-Control-Allow-Origin"], self.pages_origin)
        token = json.loads(body)["token"]
        self.assertRegex(token, r"^[A-Za-z0-9_-]{43}$")
        self.assertEqual(self.call("GET", "/api/history", cookie, **pages)[0], 401)
        pages["Authorization"] = "Bearer " + token
        self.assertEqual(self.call("GET", "/api/session", **pages)[0], 204)
        self.assertEqual(self.call("POST", "/api/history", data=self.entry(), **pages)[0], 201)
        self.assertEqual(self.rows(cookie), [])
        status, body, _ = self.call("GET", "/api/history", **pages)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)[0]["summary"], self.entry()["summary"])
        self.assertEqual(self.call("DELETE", "/api/history", **pages)[0], 204)
        self.assertEqual(json.loads(self.call("GET", "/api/history", **pages)[1]), [])

    def test_pages_origin_and_preflight(self):
        headers = {"Origin": self.pages_origin, "Access-Control-Request-Method": "POST",
                   "Access-Control-Request-Headers": "content-type, authorization, x-mera-client"}
        status, _, response = self.call("OPTIONS", "/api/history", **headers)
        self.assertEqual(status, 204)
        self.assertEqual(response["Access-Control-Allow-Origin"], self.pages_origin)
        self.assertIn("Authorization", response["Access-Control-Allow-Headers"])
        self.assertIsNone(response.get("Access-Control-Allow-Credentials"))
        headers["Origin"] = "https://other.example"
        status, _, response = self.call("OPTIONS", "/api/history", **headers)
        self.assertEqual(status, 403)
        self.assertIsNone(response.get("Access-Control-Allow-Origin"))
        for extra in [{"Origin": self.pages_origin}, {"X-Mera-Client": "pages"},
                      {"Origin": "https://other.example", "X-Mera-Client": "pages"}]:
            self.assertEqual(self.call("GET", "/api/session", **extra)[0], 403)

    def test_concurrent_inserts_page_without_loss(self):
        cookie = self.session()
        with ThreadPoolExecutor(max_workers=5) as workers:
            statuses = list(workers.map(
                lambda i: self.call("POST", "/api/history", cookie, self.entry(str(i)))[0], range(55)
            ))
        self.assertEqual(set(statuses), {201})
        page = self.rows(cookie)
        self.assertEqual(len(page), 50)
        path = "/api/history?before=" + page[-1]["id"]
        status, data, _ = self.call("GET", path, cookie)
        self.assertEqual(status, 200)
        self.assertEqual({e["calculatorId"] for e in page + json.loads(data)}, {str(i) for i in range(55)})


if __name__ == "__main__":
    unittest.main()
