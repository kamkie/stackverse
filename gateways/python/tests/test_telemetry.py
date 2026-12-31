from unittest.mock import MagicMock

from opentelemetry import logs, metrics, trace
from opentelemetry.exporter.otlp.proto.grpc import log_exporter, metric_exporter, trace_exporter
from opentelemetry.instrumentation.logging.handler import LoggingHandler
from opentelemetry.sdk.logs.export import InMemoryLogRecordExporter
from starlette.testclient import TestClient

from stackverse_gateway.app import build_app
from stackverse_gateway.config import load_config
from stackverse_gateway.logging import logger


def test_enabled_telemetry_exports_lifecycle_logs_and_detaches_handler(monkeypatch):
    # Keep process-wide providers intact and send no data to an external collector.
    monkeypatch.setattr(logs, "set_logger_provider", MagicMock())
    monkeypatch.setattr(metrics, "set_meter_provider", MagicMock())
    monkeypatch.setattr(trace, "set_tracer_provider", MagicMock())
    monkeypatch.setattr(metric_exporter, "OTLPMetricExporter", MagicMock)
    monkeypatch.setattr(trace_exporter, "OTLPSpanExporter", MagicMock)
    exporter = InMemoryLogRecordExporter()
    monkeypatch.setattr(log_exporter, "OTLPLogExporter", lambda: exporter)

    with TestClient(build_app(config=load_config({"OTEL_SDK_DISABLED": "false"}))) as client:
        assert client.get("/").status_code == 200
        assert any(isinstance(handler, LoggingHandler) for handler in logger().handlers)

    events = [entry.log_record.attributes["event"] for entry in exporter.get_finished_logs()]
    assert events == ["application_start", "application_stop"]
    assert not any(isinstance(handler, LoggingHandler) for handler in logger().handlers)
