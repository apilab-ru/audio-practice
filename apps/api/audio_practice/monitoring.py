import logging
import os
import re
from typing import Any

import sentry_sdk
from sentry_sdk.integrations.logging import (
    LoggingIntegration,
    ignore_logger,
    ignore_logger_for_events,
)

PRODUCTION_TRACE_RATE = 0.1
# The lookbehind keeps the song IDs in song addresses.
PRIVATE_ID = re.compile(
    r"(?<!songs/)\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b", re.IGNORECASE
)
QUERY = re.compile(r"\?[\w.%-]+=[^\s\"'#]*")
# PostgreSQL repeats row values in the detail line of an error.
DATABASE_DETAIL = re.compile(r"DETAIL:.*")
PRIVATE_KEYS = {"query_string", "url.query", "http.query", "user_agent.original"}
NO_PRIVATE_DATA = {
    "user_info": False,
    "cookies": {"mode": "off"},
    "http_headers": {"request": {"mode": "off"}},
    "http_bodies": [],
    "url_query_params": {"mode": "off"},
    "graphql": {"document": False, "variables": False},
    "gen_ai": {"inputs": False, "outputs": False},
    "mcp": {"inputs": False, "outputs": False},
    "database_query_data": False,
    "queues": False,
    "stack_frame_variables": False,
}


def redact(value: Any, _hint: Any = None) -> Any:
    """Copy monitoring data without private values. Keep the song ID."""
    if isinstance(value, str):
        text = PRIVATE_ID.sub("[id]", QUERY.sub("", value))
        return DATABASE_DETAIL.sub("DETAIL: [removed]", text)

    if isinstance(value, dict):
        return {
            key: item if key == "song_id" else redact(item)
            for key, item in value.items()
            if key not in PRIVATE_KEYS
        }

    if isinstance(value, (list, tuple)):
        return [redact(item) for item in value]

    return value


def trace_rate(context: dict[str, Any]) -> float:
    """Skip queries outside a request or job, such as the worker's polling."""
    if context["transaction_context"]["op"] == "db":
        return 0

    if context["parent_sampled"] is not None:
        return float(context["parent_sampled"])

    environment = os.environ.get("SENTRY_ENVIRONMENT", "production")
    return PRODUCTION_TRACE_RATE if environment == "production" else 1


def start_monitoring(service: str) -> None:
    """Report errors, traces, and logs when SENTRY_DSN is set."""
    if not os.environ.get("SENTRY_DSN"):
        return

    # The access log contains client addresses. Traces already show each request.
    ignore_logger("uvicorn.access")
    ignore_logger_for_events("uvicorn.access")
    sentry_sdk.init(
        server_name=service,
        data_collection=NO_PRIVATE_DATA,
        integrations=[LoggingIntegration(event_level=logging.ERROR)],
        traces_sampler=trace_rate,
        # Discogs, LRCLIB, and the cover services do not need our trace headers.
        trace_propagation_targets=[],
        before_send=redact,
        before_send_span=redact,
        before_send_log=redact,
    )
    scope = sentry_sdk.get_global_scope()
    scope.set_tag("service", service)
    scope.set_attribute("service", service)
