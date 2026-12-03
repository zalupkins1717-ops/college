"""Calculation dispatch, a reusable Node worker, and transactional recording."""
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
from datetime import datetime, timezone
from functools import wraps
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from threading import Lock
import uuid


LIMIT = 50
ENGINE_TIMEOUT = 10
MAX_ENGINE_OUTPUT = 8 * 1024 * 1024


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def encoded(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def valid_inputs(value):
    return isinstance(value, dict) and len(value) <= 64 and all(
        valid_text(key, 100) and valid_text(item, 4096) for key, item in value.items()
    )


def valid_text(value, limit):
    return isinstance(value, str) and len(value) <= limit and "\0" not in value and not any(
        "\ud800" <= char <= "\udfff" for char in value
    )


class CalculationEngine:
    """A single warm worker serves short, bounded requests; hung workers are replaced."""
    def __init__(self, script=None):
        self.script = script or Path(__file__).with_name("engine.cjs")
        self.lock = Lock()
        self.process = None
        self.io = ThreadPoolExecutor(max_workers=1, thread_name_prefix="mera-engine")

    @staticmethod
    def _exchange(process, message):
        process.stdin.write(message)
        process.stdin.flush()
        line = process.stdout.readline(MAX_ENGINE_OUTPUT + 1)
        if not line.endswith(b"\n") or len(line) > MAX_ENGINE_OUTPUT:
            raise OSError("Неполный ответ вычислителя.")
        return json.loads(line)

    def _stop(self):
        process, self.process = self.process, None
        if process is not None:
            if process.poll() is None:
                process.kill()
            process.wait()
            process.stdin.close()
            process.stdout.close()

    def close(self):
        with self.lock:
            self._stop()
        self.io.shutdown(wait=True)

    def run(self, calculator_id, inputs):
        wire = encoded({"calculatorId": calculator_id, "inputs": inputs}).encode() + b"\n"
        if not self.lock.acquire(timeout=ENGINE_TIMEOUT):
            raise ApiError(503, "Сервер занят. Повторите расчёт.")
        try:
            if self.process is None or self.process.poll() is not None:
                self._stop()
                self.process = subprocess.Popen(
                    ["node", str(self.script)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                )
            operation = self.io.submit(self._exchange, self.process, wire)
            data = operation.result(timeout=ENGINE_TIMEOUT)
            if isinstance(data, dict) and isinstance(data.get("error"), str):
                raise ApiError(422, data["error"])
            if not isinstance(data, dict) or not isinstance(data.get("result"), dict) or not isinstance(data.get("entry"), dict):
                raise ValueError("Некорректный ответ вычислителя.")
            return data
        except (FutureTimeout, OSError, ValueError, RecursionError, RuntimeError):
            self._stop()
            raise ApiError(503, "Вычислитель временно недоступен. Повторите расчёт.") from None
        finally:
            self.lock.release()


def stored(row):
    entry = {
        "id": row["id"], "createdAt": row["created_at"], "calculatorId": row["calculator"],
        "inputs": json.loads(row["inputs"]), "title": row["title"], "summary": row["summary"],
        "details": json.loads(row["details"]), "unit": row["unit"],
    }
    if row["numerical_result"] is not None:
        entry["numericalResult"] = json.loads(row["numerical_result"])
    return entry


def compact_entry(entry):
    compact = entry.copy()
    numbers = compact.pop("numericalResult", None)
    if numbers and "value" in numbers:
        compact["numericalResult"] = {"value": numbers["value"]}
    return compact


def insert_entry(db, owner, entry, entry_id):
    """Call inside the owner's write transaction (including any associated result)."""
    now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    db.execute("""INSERT INTO calculations
        (id,owner,created_at,calculator,title,inputs,summary,details,unit,numerical_result)
        VALUES (?,?,?,?,?,?,?,?,?,?)""",
               (entry_id, owner, now, entry["calculatorId"], entry["title"], encoded(entry["inputs"]),
                entry["summary"], encoded(entry["details"]), entry["unit"],
                encoded(entry["numericalResult"]) if "numericalResult" in entry else None))
    db.execute("""DELETE FROM calculations WHERE owner=? AND sequence <=
        (SELECT sequence FROM calculations WHERE owner=? ORDER BY sequence DESC LIMIT 1 OFFSET ?)""",
               (owner, owner, LIMIT))
    return {**entry, "id": entry_id, "createdAt": now}


# Reuse matching entry fields instead of storing a second copy of the plotted curve.
def pack_result(result, entry):
    extra = result.copy()
    shared = []
    for key in ("summary", "details", "value", "segments"):
        origin = entry if key in ("summary", "details") else entry.get("numericalResult", {})
        if key in result and key in origin and result[key] == origin[key]:
            del extra[key]
            shared.append(key)
    return encoded([shared, extra])


def unpack_result(payload, entry):
    shared, result = json.loads(payload)
    for key in shared:
        origin = entry if key in ("summary", "details") else entry["numericalResult"]
        result[key] = origin[key]
    return result


def fetch_entry(db, owner, entry_id):
    return db.execute("""SELECT c.*, r.request_hash, r.result_payload FROM calculations c
        LEFT JOIN calculation_receipts r ON r.calculation_id=c.id
        WHERE c.id=? AND c.owner=?""", (entry_id, owner)).fetchone()


def replay(db, owner, entry_id, fingerprint):
    row = fetch_entry(db, owner, entry_id)
    if row is None:
        return None
    if row["request_hash"] != fingerprint:
        raise ApiError(409, "Этот запрос уже выполнен с другими исходными данными.")
    entry = stored(row)
    return {"entry": compact_entry(entry), "result": unpack_result(row["result_payload"], entry)}


def calculation(*method_ids):
    """Declare supported methods and validate the caller's command before running it."""
    methods = frozenset(method_ids)

    def decorate(function):
        @wraps(function)
        def checked(self, database, owner, command):
            if not isinstance(command, dict) or set(command) != {"calculatorId", "inputs", "requestId"}:
                raise ApiError(400, "Нужны метод, параметры и идентификатор запроса.")
            name = command["calculatorId"]
            if not isinstance(name, str) or name not in methods:
                raise ApiError(422, "Неизвестный метод вычисления.")
            if not valid_inputs(command["inputs"]):
                raise ApiError(400, "Некорректные поля расчёта.")
            try:
                request_id = str(uuid.UUID(command["requestId"]))
            except (TypeError, ValueError, AttributeError):
                raise ApiError(400, "Некорректный идентификатор запроса.") from None
            return function(self, database, owner, name, command["inputs"], request_id)
        return checked
    return decorate


def save_calculation(function):
    """Record a successful calculation once, even when two identical requests race."""
    @wraps(function)
    def recorded(self, database, owner, method, inputs, request_id):
        entry_id = str(uuid.uuid5(uuid.NAMESPACE_URL, owner + "/" + request_id))
        fingerprint = sha256(json.dumps([method, inputs], sort_keys=True).encode()).hexdigest()
        with database.session() as db:
            existing = replay(db, owner, entry_id, fingerprint)
        if existing is not None:
            return existing
        # The worker may be busy; no database connection or transaction is held here.
        output = function(self, method, inputs)
        entry, result = output["entry"], output["result"]
        payload = pack_result(result, entry)
        with database.session() as db, db.write(owner):
            # A competing request may have finished while the engine was working.
            existing = replay(db, owner, entry_id, fingerprint)
            if existing is not None:
                return existing
            record = insert_entry(db, owner, entry, entry_id)
            db.execute("INSERT INTO calculation_receipts (calculation_id,request_hash,result_payload) VALUES (?,?,?)",
                       (entry_id, fingerprint, payload))
        return {"result": result, "entry": compact_entry(record)}
    return recorded


class CalculationService:
    def __init__(self, engine):
        self.engine = engine

    @calculation("area", "errors", "rounding", "operations", "cancellation",
                 "derivative", "partial", "plot", "bisection", "chord", "newton")
    @save_calculation
    def calculate(self, method, inputs):
        return self.engine.run(method, inputs)
