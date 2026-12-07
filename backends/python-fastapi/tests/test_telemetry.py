import os
import subprocess
import sys
import textwrap


def _run(code: str, *, enabled: bool) -> None:
    env = os.environ.copy()
    env["OTEL_SDK_DISABLED"] = "false" if enabled else "true"
    env.pop("OTEL_PYTHON_LOGGING_AUTO_INSTRUMENTATION_ENABLED", None)
    subprocess.run([sys.executable, "-c", textwrap.dedent(code)], env=env, check=True)


def test_startup_import_with_telemetry_disabled() -> None:
    _run("import stackverse_backend.main", enabled=False)


def test_enabled_logging_exports_once_and_preserves_existing_handler() -> None:
    _run(
        """
        import logging
        from unittest.mock import MagicMock

        from fastapi import FastAPI
        from opentelemetry.sdk.logs.export import InMemoryLogRecordExporter, SimpleLogRecordProcessor
        from stackverse_backend import telemetry

        exporter = InMemoryLogRecordExporter()
        telemetry.OTLPLogExporter = lambda: exporter
        telemetry.BatchLogRecordProcessor = SimpleLogRecordProcessor
        telemetry.OTLPSpanExporter = MagicMock
        telemetry.OTLPMetricExporter = MagicMock
        telemetry.PsycopgInstrumentor = MagicMock
        telemetry.FastAPIInstrumentor = MagicMock()
        root = logging.getLogger()
        existing = logging.StreamHandler()
        root.addHandler(existing)
        root.setLevel(logging.INFO)
        telemetry.configure_telemetry(FastAPI())
        assert existing in root.handlers
        logging.getLogger("stackverse.test").info("one test log")
        records = exporter.get_finished_logs()
        assert len(records) == 1
        assert records[0].log_record.body == "one test log"
        telemetry.shutdown_telemetry()
        """,
        enabled=True,
    )
