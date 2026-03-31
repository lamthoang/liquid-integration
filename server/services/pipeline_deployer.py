"""Deploy and execute generated pipelines on Databricks serverless compute.

Strategy:
- sql_view / ctas: Statement Execution API on serverless SQL warehouse.
- sdp: Pipelines API -- upload SQL to workspace, create a pipeline, then
  start_update (with validate_only for dry-run, without for real deploy).
"""

import re
import time
import uuid
import logging
from dataclasses import dataclass, field
from enum import Enum
from typing import Callable, Optional

from databricks.sdk.service.sql import StatementState
from databricks.sdk.service.pipelines import (
    PipelineLibrary,
    FileLibrary,
    UpdateInfoState,
)
from server.config import get_workspace_client, get_warehouse_id

log = logging.getLogger(__name__)


class DeployStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"


class DeployStage(str, Enum):
    QUEUED = "queued"
    PREPARING_SQL = "preparing_sql"
    UPLOADING = "uploading"
    CREATING_PIPELINE = "creating_pipeline"
    SUBMITTING = "submitting"
    WAITING_FOR_COMPUTE = "waiting_for_compute"
    EXECUTING = "executing"
    VERIFYING = "verifying"
    DONE = "done"


STAGE_LABELS = {
    DeployStage.QUEUED: "Queued",
    DeployStage.PREPARING_SQL: "Preparing SQL",
    DeployStage.UPLOADING: "Uploading to workspace",
    DeployStage.CREATING_PIPELINE: "Creating pipeline",
    DeployStage.SUBMITTING: "Submitting to warehouse",
    DeployStage.WAITING_FOR_COMPUTE: "Waiting for compute",
    DeployStage.EXECUTING: "Executing query",
    DeployStage.VERIFYING: "Verifying results",
    DeployStage.DONE: "Complete",
}

STAGE_ORDER = list(DeployStage)

StageCallback = Callable[[str, "DeployStage", str], None]


@dataclass
class DeploymentRecord:
    id: str
    target_table: str
    pipeline_type: str
    status: DeployStatus = DeployStatus.PENDING
    stage: DeployStage = DeployStage.QUEUED
    stage_label: str = "Queued"
    stages_completed: list[str] = field(default_factory=list)
    started_at: float = 0
    finished_at: float = 0
    error: str = ""
    row_count: int | None = None
    executed_sql: str = ""
    statement_id: str = ""

    def to_dict(self) -> dict:
        d = {
            "id": self.id,
            "target_table": self.target_table,
            "pipeline_type": self.pipeline_type,
            "status": self.status.value,
            "stage": self.stage.value,
            "stage_label": self.stage_label,
            "stages_completed": self.stages_completed,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "duration_ms": int((self.finished_at - self.started_at) * 1000)
            if self.finished_at and self.started_at
            else None,
        }
        if self.error:
            d["error"] = self.error
        if self.row_count is not None:
            d["row_count"] = self.row_count
        if self.executed_sql:
            d["executed_sql"] = self.executed_sql[:500]
        if self.statement_id:
            d["statement_id"] = self.statement_id
        return d


_deployments: dict[str, list[DeploymentRecord]] = {}


def get_deployment_group(group_id: str) -> list[DeploymentRecord]:
    return _deployments.get(group_id, [])


def _clean_sql(raw: str) -> str:
    """Strip SQL comments and trailing semicolons for the Statement Execution API."""
    lines = raw.strip().splitlines()
    cleaned = [l for l in lines if not l.strip().startswith("--")]
    sql = "\n".join(cleaned).strip()
    while sql.endswith(";"):
        sql = sql[:-1].strip()
    return sql


def _extract_sql_from_sdp(code: str) -> str | None:
    """Pull the SQL query out of an SDP (Spark Declarative Pipeline) Python wrapper."""
    match = re.search(r'spark\.sql\(\s*"""(.*?)"""\s*\)', code, re.DOTALL)
    if match:
        return match.group(1).strip()
    match = re.search(r"spark\.sql\(\s*'''(.*?)'''\s*\)", code, re.DOTALL)
    if match:
        return match.group(1).strip()
    return None


def _extract_sql_from_pyspark(code: str) -> str | None:
    """Pull the SQL query out of a PySpark notebook wrapper."""
    match = re.search(r'spark\.sql\(\s*"""(.*?)"""\s*\)', code, re.DOTALL)
    if match:
        return match.group(1).strip()
    match = re.search(r"spark\.sql\(\s*'''(.*?)'''\s*\)", code, re.DOTALL)
    if match:
        return match.group(1).strip()
    return None


def _to_sql(pipeline: dict) -> str | None:
    """Convert any pipeline type to executable SQL. Returns None if not possible."""
    ptype = pipeline.get("type", "")
    code = pipeline.get("code", "")
    target = pipeline.get("target_table", "")

    if ptype in ("sql_view", "ctas", "sdp"):
        return _clean_sql(code)

    if ptype in ("dlt",):
        inner_sql = _extract_sql_from_sdp(code)
        if inner_sql:
            return f"CREATE OR REPLACE TABLE {target}\nAS\n{_clean_sql(inner_sql)}"

    if ptype == "pyspark_notebook":
        inner_sql = _extract_sql_from_pyspark(code)
        if inner_sql:
            return f"CREATE OR REPLACE TABLE {target}\nAS\n{_clean_sql(inner_sql)}"

    return None


_TERMINAL_STATES = {
    UpdateInfoState.COMPLETED,
    UpdateInfoState.FAILED,
    UpdateInfoState.CANCELED,
}

_sdp_pipeline_cache: dict[str, str] = {}
_sdp_workspace_dir: str | None = None


def _get_sdp_workspace_dir(w) -> str:
    """Resolve the SDP file upload directory under the current user's home."""
    global _sdp_workspace_dir
    if _sdp_workspace_dir:
        return _sdp_workspace_dir
    try:
        me = w.current_user.me()
        username = me.user_name
    except Exception:
        username = "liquid-integration"
    _sdp_workspace_dir = f"/Users/{username}/liquid-integration/sdp_pipelines"
    return _sdp_workspace_dir


def _upload_sdp_file(w, code: str, target_table: str) -> str:
    """Upload SDP SQL code as a file in the workspace. Returns the path."""
    import base64
    dir_path = _get_sdp_workspace_dir(w)
    try:
        w.workspace.mkdirs(dir_path)
    except Exception:
        pass

    file_path = f"{dir_path}/{target_table}.sql"
    content_b64 = base64.b64encode(code.encode("utf-8")).decode("utf-8")
    from databricks.sdk.service.workspace import ImportFormat, Language
    try:
        w.workspace.import_(
            path=file_path,
            content=content_b64,
            format=ImportFormat.SOURCE,
            language=Language.SQL,
            overwrite=True,
        )
    except Exception:
        try:
            w.workspace.delete(file_path, recursive=False)
        except Exception:
            pass
        w.workspace.import_(
            path=file_path,
            content=content_b64,
            format=ImportFormat.SOURCE,
            language=Language.SQL,
            overwrite=True,
        )
    return file_path


def _create_sdp_pipeline(w, pipeline_name: str, file_paths: list[str],
                          catalog: str, schema: str) -> str:
    """Create (or reuse) a serverless SDP pipeline. Returns pipeline_id."""
    cache_key = pipeline_name
    if cache_key in _sdp_pipeline_cache:
        existing_id = _sdp_pipeline_cache[cache_key]
        try:
            w.pipelines.get(existing_id)
            w.pipelines.update(
                pipeline_id=existing_id,
                name=pipeline_name,
                libraries=[PipelineLibrary(file=FileLibrary(path=p)) for p in file_paths],
                catalog=catalog,
                schema=schema,
                serverless=True,
                development=True,
            )
            return existing_id
        except Exception:
            pass

    resp = w.pipelines.create(
        name=pipeline_name,
        libraries=[PipelineLibrary(file=FileLibrary(path=p)) for p in file_paths],
        catalog=catalog,
        schema=schema,
        serverless=True,
        development=True,
    )
    pid = resp.pipeline_id
    _sdp_pipeline_cache[cache_key] = pid
    return pid


def _poll_update(w, pipeline_id: str, update_id: str,
                  on_stage: Optional["StageCallback"] = None,
                  rec: Optional["DeploymentRecord"] = None,
                  max_polls: int = 180) -> dict:
    """Poll a pipeline update until terminal state. Returns update info dict."""
    moved_to_executing = False
    for _ in range(max_polls):
        update = w.pipelines.get_update(pipeline_id, update_id)
        info = update.update
        if info is None:
            time.sleep(5)
            continue
        state = info.state

        if state in (UpdateInfoState.WAITING_FOR_RESOURCES, UpdateInfoState.QUEUED,
                      UpdateInfoState.INITIALIZING, UpdateInfoState.SETTING_UP_TABLES):
            if rec and on_stage and not moved_to_executing:
                if state in (UpdateInfoState.SETTING_UP_TABLES, UpdateInfoState.INITIALIZING):
                    _advance_stage(rec, DeployStage.EXECUTING, on_stage)
                    moved_to_executing = True
            time.sleep(5)
            continue

        if state == UpdateInfoState.RUNNING:
            if rec and on_stage and not moved_to_executing:
                _advance_stage(rec, DeployStage.EXECUTING, on_stage)
                moved_to_executing = True
            time.sleep(5)
            continue

        if state in _TERMINAL_STATES:
            return {
                "state": state.value if state else "UNKNOWN",
                "creation_time": info.creation_time,
            }

        time.sleep(5)

    return {"state": "TIMEOUT", "error": "Pipeline update did not complete in time"}


def _get_pipeline_events_error(w, pipeline_id: str) -> str:
    """Fetch the most recent error event from a pipeline."""
    try:
        events = w.pipelines.list_pipeline_events(
            pipeline_id=pipeline_id,
            filter='level="ERROR"',
            max_results=5,
        )
        messages = []
        for ev in events:
            if ev.message:
                messages.append(ev.message)
            if ev.error and hasattr(ev.error, "exceptions"):
                for ex in (ev.error.exceptions or []):
                    if hasattr(ex, "message") and ex.message:
                        messages.append(ex.message)
        return "; ".join(messages[:3]) if messages else "Unknown pipeline error"
    except Exception as e:
        return f"Failed to retrieve error events: {e}"


def _advance_stage(
    rec: DeploymentRecord,
    stage: DeployStage,
    on_stage: Optional[StageCallback] = None,
):
    """Move a record to the next stage and fire the callback."""
    rec.stage = stage
    rec.stage_label = STAGE_LABELS[stage]
    rec.stages_completed.append(stage.value)
    if on_stage:
        on_stage(rec.id, stage, rec.stage_label)


def _deploy_sql_pipeline(
    pipeline: dict,
    rec: DeploymentRecord,
    on_stage: Optional[StageCallback] = None,
) -> DeploymentRecord:
    """Deploy a sql_view/ctas pipeline via Statement Execution API."""
    _advance_stage(rec, DeployStage.PREPARING_SQL, on_stage)

    sql = _to_sql(pipeline)
    if not sql:
        rec.status = DeployStatus.FAILED
        rec.error = f"Could not convert {rec.pipeline_type} pipeline to SQL"
        rec.finished_at = time.time()
        _advance_stage(rec, DeployStage.DONE, on_stage)
        return rec

    rec.executed_sql = sql
    _advance_stage(rec, DeployStage.SUBMITTING, on_stage)

    w = get_workspace_client()
    wh_id = get_warehouse_id()

    response = w.statement_execution.execute_statement(
        warehouse_id=wh_id,
        statement=sql,
        wait_timeout="0s",
    )

    rec.statement_id = response.statement_id or ""
    state = response.status.state if response.status else None

    _advance_stage(rec, DeployStage.WAITING_FOR_COMPUTE, on_stage)

    moved_to_executing = False
    for _ in range(120):
        if state not in (StatementState.PENDING, StatementState.RUNNING):
            break
        if state == StatementState.RUNNING and not moved_to_executing:
            _advance_stage(rec, DeployStage.EXECUTING, on_stage)
            moved_to_executing = True
        time.sleep(5)
        response = w.statement_execution.get_statement(rec.statement_id)
        state = response.status.state if response.status else None

    if not moved_to_executing:
        _advance_stage(rec, DeployStage.EXECUTING, on_stage)

    _advance_stage(rec, DeployStage.VERIFYING, on_stage)

    if state == StatementState.SUCCEEDED:
        row_count = None
        if response.manifest and response.manifest.total_row_count is not None:
            row_count = response.manifest.total_row_count
        rec.status = DeployStatus.SUCCESS
        rec.row_count = row_count
    else:
        rec.status = DeployStatus.FAILED
        error = ""
        if response.status and response.status.error:
            error = response.status.error.message or str(response.status.error)
        rec.error = error or f"Statement ended in state: {state}"

    return rec


def _deploy_sdp_pipeline(
    pipeline: dict,
    rec: DeploymentRecord,
    catalog: str,
    schema: str,
    on_stage: Optional[StageCallback] = None,
) -> DeploymentRecord:
    """Deploy an SDP pipeline via the Pipelines API."""
    code = pipeline.get("code", "")
    target = pipeline.get("target_table", "unknown")
    rec.executed_sql = code[:500]

    w = get_workspace_client()

    _advance_stage(rec, DeployStage.UPLOADING, on_stage)
    file_path = _upload_sdp_file(w, code, target)

    _advance_stage(rec, DeployStage.CREATING_PIPELINE, on_stage)
    pipeline_name = f"liquid-{target}"
    pid = _create_sdp_pipeline(w, pipeline_name, [file_path], catalog, schema)
    rec.statement_id = pid

    _advance_stage(rec, DeployStage.SUBMITTING, on_stage)
    resp = w.pipelines.start_update(pipeline_id=pid)
    update_id = resp.update_id
    log.info("SDP deploy: started update %s for pipeline %s", update_id, pid)

    _advance_stage(rec, DeployStage.WAITING_FOR_COMPUTE, on_stage)
    poll_result = _poll_update(w, pid, update_id, on_stage, rec, max_polls=180)

    _advance_stage(rec, DeployStage.VERIFYING, on_stage)

    if poll_result["state"] == "COMPLETED":
        rec.status = DeployStatus.SUCCESS
    else:
        rec.status = DeployStatus.FAILED
        rec.error = _get_pipeline_events_error(w, pid)

    return rec


def deploy_pipeline(
    pipeline: dict,
    on_stage: Optional[StageCallback] = None,
    catalog: str = "",
    schema: str = "",
) -> DeploymentRecord:
    """Deploy a single pipeline. Routes to the correct engine based on type.

    on_stage is called each time the deployment advances to a new stage so
    callers can stream live progress to the UI.
    """
    rec = DeploymentRecord(
        id=str(uuid.uuid4()),
        target_table=pipeline.get("target_table", "unknown"),
        pipeline_type=pipeline.get("type", "unknown"),
    )
    rec.status = DeployStatus.RUNNING
    rec.started_at = time.time()

    try:
        ptype = pipeline.get("type", "")
        if ptype == "sdp":
            _deploy_sdp_pipeline(pipeline, rec, catalog, schema, on_stage)
        else:
            _deploy_sql_pipeline(pipeline, rec, on_stage)
    except Exception as e:
        rec.status = DeployStatus.FAILED
        rec.error = str(e)
    finally:
        rec.finished_at = time.time()
        _advance_stage(rec, DeployStage.DONE, on_stage)

    return rec


def _extract_select_for_explain(sql: str) -> str:
    """Extract the SELECT portion from a DDL statement for use with EXPLAIN.

    EXPLAIN only works on SELECT (not CREATE VIEW/TABLE/MATERIALIZED VIEW),
    so we strip the DDL wrapper and return just the query.
    """
    upper = sql.upper().strip()
    as_pattern = re.compile(r'\bAS\s*\n', re.IGNORECASE)
    match = as_pattern.search(sql)
    if match:
        select_part = sql[match.end():].strip()
        if select_part.upper().startswith("SELECT"):
            return select_part
    for keyword in ("SELECT",):
        idx = upper.find(keyword)
        if idx >= 0:
            return sql[idx:]
    return sql


def _dry_run_sql_pipeline(pipeline: dict) -> dict:
    """Validate a sql_view/ctas pipeline via EXPLAIN."""
    target = pipeline.get("target_table", "unknown")
    result: dict = {"target_table": target, "valid": False, "sql": "", "error": ""}

    sql = _to_sql(pipeline)
    if not sql:
        result["error"] = f"Could not convert {pipeline.get('type', 'unknown')} pipeline to SQL"
        return result

    result["sql"] = sql[:500]
    select_sql = _extract_select_for_explain(sql)
    explain_sql = f"EXPLAIN {select_sql}"

    try:
        w = get_workspace_client()
        wh_id = get_warehouse_id()

        response = w.statement_execution.execute_statement(
            warehouse_id=wh_id,
            statement=explain_sql,
            wait_timeout="50s",
        )
        state = response.status.state if response.status else None

        if state == StatementState.SUCCEEDED:
            plan_text = ""
            if response.result and response.result.data_array:
                plan_text = "\n".join(
                    row[0] for row in response.result.data_array if row
                )
            result["valid"] = True
            result["plan"] = plan_text[:2000]
        else:
            error = ""
            if response.status and response.status.error:
                error = response.status.error.message or str(response.status.error)
            result["error"] = error or f"EXPLAIN ended in state: {state}"
    except Exception as e:
        result["error"] = str(e)

    return result


def _dry_run_sdp_pipeline(pipeline: dict, catalog: str, schema: str) -> dict:
    """Validate an SDP pipeline via Pipelines API start_update(validate_only=True)."""
    target = pipeline.get("target_table", "unknown")
    code = pipeline.get("code", "")
    result: dict = {"target_table": target, "valid": False, "sql": code[:500], "error": ""}

    try:
        w = get_workspace_client()

        file_path = _upload_sdp_file(w, code, target)
        log.info("SDP dry-run: uploaded %s", file_path)

        pipeline_name = f"liquid-validate-{target}-{uuid.uuid4().hex[:6]}"
        pid = _create_sdp_pipeline(w, pipeline_name, [file_path], catalog, schema)
        log.info("SDP dry-run: created pipeline %s (%s)", pipeline_name, pid)

        resp = w.pipelines.start_update(pipeline_id=pid, validate_only=True)
        update_id = resp.update_id
        log.info("SDP dry-run: started validate_only update %s", update_id)

        poll_result = _poll_update(w, pid, update_id, max_polls=120)

        if poll_result["state"] == "COMPLETED":
            result["valid"] = True
            result["plan"] = f"Pipeline validation passed (pipeline_id={pid})"
            result["pipeline_id"] = pid
        else:
            error_msg = _get_pipeline_events_error(w, pid)
            result["error"] = error_msg or f"Validation ended in state: {poll_result['state']}"
            try:
                w.pipelines.delete(pid)
            except Exception:
                pass

    except Exception as e:
        result["error"] = str(e)

    return result


def dry_run_pipeline(pipeline: dict, catalog: str = "", schema: str = "") -> dict:
    """Validate a pipeline without executing it.

    sql_view/ctas use EXPLAIN. sdp uses the Pipelines API validate_only mode.
    """
    ptype = pipeline.get("type", "")
    if ptype == "sdp":
        return _dry_run_sdp_pipeline(pipeline, catalog, schema)
    return _dry_run_sql_pipeline(pipeline)


def dry_run_all(pipelines: list[dict], catalog: str = "", schema: str = "") -> list[dict]:
    """Validate all pipelines. SDP uses Pipelines API; sql_view/ctas use EXPLAIN."""
    return [dry_run_pipeline(p, catalog, schema) for p in pipelines]


def deploy_all(pipelines: list[dict]) -> str:
    """Register a deployment group. Returns a group ID."""
    group_id = str(uuid.uuid4())
    records = [
        DeploymentRecord(
            id=str(uuid.uuid4()),
            target_table=p.get("target_table", "unknown"),
            pipeline_type=p.get("type", "unknown"),
            status=DeployStatus.PENDING,
            stage=DeployStage.QUEUED,
            stage_label="Queued",
        )
        for p in pipelines
    ]
    _deployments[group_id] = records
    return group_id
