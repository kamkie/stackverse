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


def test_logging_context_and_shutdown() -> None:
    _run(
        """
        import io
        import json
        import logging
        from unittest.mock import MagicMock

        from fastapi import FastAPI
        from opentelemetry import trace
        from opentelemetry.sdk.logs.export import InMemoryLogRecordExporter, SimpleLogRecordProcessor
        from opentelemetry.trace import NonRecordingSpan, SpanContext, TraceFlags, TraceState
        from stackverse_backend import telemetry
        from stackverse_backend.logging_setup import JsonFormatter

        exporter = InMemoryLogRecordExporter()
        telemetry.OTLPLogExporter = lambda: exporter
        telemetry.BatchLogRecordProcessor = SimpleLogRecordProcessor
        telemetry.OTLPSpanExporter = MagicMock
        telemetry.OTLPMetricExporter = MagicMock
        telemetry.PsycopgInstrumentor = MagicMock
        telemetry.FastAPIInstrumentor = MagicMock()
        root = logging.getLogger()
        output = io.StringIO()
        existing = logging.StreamHandler(output)
        existing.setFormatter(JsonFormatter())
        root.handlers[:] = [existing]
        root.setLevel(logging.INFO)
        original_factory = logging.getLogRecordFactory()
        telemetry.configure_telemetry(FastAPI())
        assert existing in root.handlers
        assert logging.getLogRecordFactory() is original_factory
        logger = logging.getLogger("stackverse.test")
        logger.info("outside")
        context = SpanContext(0x123, 0x456, False, TraceFlags(TraceFlags.SAMPLED), TraceState())
        with trace.use_span(NonRecordingSpan(context)):
            logger.info("inside")
        lines = [json.loads(line) for line in output.getvalue().splitlines()]
        assert [line["message"] for line in lines] == ["outside", "inside"]
        assert "trace_id" not in lines[0] and "span_id" not in lines[0]
        assert lines[1]["trace_id"] == f"{context.trace_id:032x}"
        assert lines[1]["span_id"] == f"{context.span_id:016x}"
        records = exporter.get_finished_logs()
        assert len(records) == 2
        for line, exported in zip(lines, records, strict=True):
            for key in ("otelTraceID", "otelSpanID", "otelServiceName", "otelTraceSampled"):
                assert key not in line
                assert key not in (exported.log_record.attributes or {})
        assert records[0].log_record.trace_id in (None, 0)
        assert records[0].log_record.span_id in (None, 0)
        assert records[1].log_record.trace_id == context.trace_id
        assert records[1].log_record.span_id == context.span_id
        handler = telemetry._log_handler
        telemetry.shutdown_telemetry()
        assert handler not in root.handlers
        assert existing in root.handlers
        assert logging.getLogRecordFactory() is original_factory
        logger.info("after shutdown")
        assert json.loads(output.getvalue().splitlines()[-1])["message"] == "after shutdown"
        """,
        enabled=True,
    )
