#!/usr/bin/env python3
"""Test Gufo dashboard semantics with real promtool and synthetic metric sequences."""
import json
from pathlib import Path
import re
import subprocess
import tempfile

import yaml

import dashboard_panels

ROOT = Path(__file__).resolve().parents[1]


def expression(title: str, index: int = 0) -> str:
    return dashboard_panels.expression("gufo", title, index)


def series(name: str, values: str, job: str = "gufo", **labels: str) -> dict[str, str]:
    instance = "127.0.0.1:8080" if job == "gufo" else "127.0.0.1:9115"
    dimensions = ",".join(f'{key}="{value}"' for key, value in dict(job=job, instance=instance, **labels).items())
    return {"series": f"{name}{{{dimensions}}}", "values": values}


def check(inputs: list[dict[str, str]], query: str, expected: float | None, job: str = "gufo") -> dict:
    instance = "127.0.0.1:8080" if job == "gufo" else "127.0.0.1:9115"
    samples = [] if expected is None else [{"labels": f'{{job="{job}",instance="{instance}"}}', "value": expected}]
    return {"interval": "10s", "input_series": inputs,
            "promql_expr_test": [{"expr": f"sum without (__name__) ({query})", "eval_time": "1m", "exp_samples": samples}]}


base = [series("up", "1+0x6"), series("up", "1+0x6", "gufo-ready"),
        series("probe_success", "1+0x6", "gufo-ready")]
counter = series("llamacpp:tokens_predicted_total", "0 100 200 300 400 0 100")
tests = [
    check(base + [counter], "(" + expression("Aggregate wall-time throughput", 1) + ") > bool 0", 1),
    # HTTP probe collection success is not model readiness.
    check(base[:2] + [series("probe_success", "0+0x6", "gufo-ready"), counter],
          expression("Token counters, since process start", 2), None),
    check([series("up", "0+0x6", "gufo-ready"), series("probe_success", "1+0x6", "gufo-ready")],
          expression("Model readiness"), None, "gufo-ready"),
    check([series("up", "1+0x6", "gufo-ready"), series("probe_success", "0+0x6", "gufo-ready")],
          expression("Model readiness"), 0, "gufo-ready"),
    check(base[1:] + [series("up", "0+0x6"), counter], expression("Token counters, since process start", 2), None),
    # Latest positive speed must remain historical while idle, not be differentiated as a counter.
    check(base + [series("llamacpp:predicted_tokens_seconds", "50+0x6"),
                  series("llamacpp:requests_processing", "0+0x6")],
          expression("Latest positive request processing speed", 1), 50),
    check(base + [series("llamacpp:predicted_tokens_seconds", "0+0x6")],
          expression("Latest positive request processing speed", 1), None),
    check(base + [series("llamacpp:n_tokens_max", "100 150 150 150 150 150 150")],
          expression("Largest completed sequence, since process start"), 150),
    check(base + [series("llamacpp:spec_decode_num_accepted_tokens_total", "0+0x6"),
                  series("llamacpp:spec_decode_num_draft_tokens_total", "0+0x6")],
          expression("Draft acceptance share"), None),
    check(base + [series("llamacpp:prompt_tokens_cached_total", "0+0x6"),
                  series("llamacpp:prompt_tokens_total", "0+0x6")],
          expression("Reused prompt share"), None),
    check(base + [series("gufo_prefix_cache_hits_total", "0+2x6"), series("gufo_prefix_cache_queries_total", "0+8x6")],
          expression("Prefix-cache hit rate"), 0.25),
    check(base + [series("gufo_prefix_cache_hits_total", "0+0x6"), series("gufo_prefix_cache_queries_total", "0+0x6")],
          expression("Prefix-cache hit rate"), None),
    check(base + [series("gufo_request_success_total", "0+1x6", finished_reason="length"),
                  series("gufo_request_success_total", "0+3x6", finished_reason="stop")],
          expression("Request outcomes"), 0.25),
    check(base + [series("gufo_request_preemptions_total", "7+0x6")], expression("Request outcomes", 1), 7),
]
# All observations fall in the first bucket. Linear interpolation gives a known quantile.
for title, index, metric, quantile in (
    ("Time to first token and queue wait", 0, "time_to_first_token", 0.50),
    ("Time to first token and queue wait", 1, "time_to_first_token", 0.95),
    ("Time to first token and queue wait", 2, "request_queue", 0.50),
    ("Time to first token and queue wait", 3, "request_queue", 0.95),
    ("Completion and output-token latency", 0, "e2e_request_latency", 0.95),
    ("Completion and output-token latency", 1, "time_per_output_token", 0.95),
):
    buckets = [series(f"gufo_{metric}_seconds_bucket", "0+1x6", le=bound) for bound in ("1.0", "+Inf")]
    tests.append(check(base + buckets, expression(title, index), quantile))

# Each histogram keeps only its own bucket grid, and every success sample needs a finish reason.
job = next(job for job in yaml.safe_load((ROOT / "config/monitoring/prometheus.yml").read_text())["scrape_configs"] if job["job_name"] == "gufo")
names, labels = (re.compile(rule["regex"]) for rule in job["metric_relabel_configs"][:2])
for name, le, reason, kept in (
    ("gufo_time_to_first_token_seconds_bucket", "1200.0", "", True),
    ("gufo_time_per_output_token_seconds_bucket", "0.005", "", True),
    ("gufo_time_per_output_token_seconds_bucket", "1200.0", "", False),
    ("gufo_request_queue_seconds_bucket", "", "", False),
    ("gufo_e2e_request_latency_seconds_sum", "", "", True),
    ("gufo_request_success_total", "", "length", True),
    ("gufo_request_success_total", "", "", False),
    ("gufo_request_preemptions_total", "", "", True),
    ("llamacpp:prompt_tokens_total", "", "", True),
    ("gufo_request_params_n_bucket", "1.0", "", False),
):
    assert bool(names.fullmatch(name) and labels.fullmatch(f"{name};{le};{reason}")) == kept, (name, le, reason)

pins = dict(line.split("=", 1) for line in (ROOT / "config/monitoring/pins.env").read_text().splitlines() if line and not line.startswith("#"))
with tempfile.TemporaryDirectory(prefix="gufo-promql-") as directory:
    path = Path(directory) / "tests.json"
    path.write_text(json.dumps({"evaluation_interval": "10s", "tests": tests}))
    subprocess.run(["podman", "run", "--rm", "--pull=never", "--network=none", "--read-only",
                    "--cap-drop=all", "--security-opt=no-new-privileges", "--entrypoint=/bin/promtool",
                    "-v", f"{path}:/tests.json:ro", pins["PROMETHEUS_IMAGE"], "test", "rules", "/tests.json"], check=True, timeout=30)
print("Gufo readiness, speed, latency quantiles, cache and request accounting checks passed.")
