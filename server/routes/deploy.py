"""Routes for deploying and executing pipelines on Databricks."""

import json
import asyncio
import queue
from concurrent.futures import ThreadPoolExecutor
from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse
from server.services.pipeline_deployer import (
    deploy_all,
    get_deployment_group,
    deploy_pipeline,
    dry_run_all,
    DeployStatus,
    DeployStage,
    STAGE_LABELS,
    STAGE_ORDER,
)

router = APIRouter()
_executor = ThreadPoolExecutor(max_workers=2)


@router.post("/deploy/validate")
async def validate_pipelines(request_body: dict):
    """Dry-run all pipelines. sql_view/ctas use EXPLAIN; sdp uses Pipelines API validate_only."""
    pipelines = request_body.get("pipelines", [])
    catalog = request_body.get("catalog", "")
    schema = request_body.get("schema", "")
    if not pipelines:
        return JSONResponse({"error": "No pipelines provided"}, status_code=400)

    loop = asyncio.get_event_loop()
    results = await loop.run_in_executor(
        _executor, dry_run_all, pipelines, catalog, schema
    )

    all_valid = all(r["valid"] for r in results)
    return {
        "all_valid": all_valid,
        "results": results,
        "valid_count": sum(1 for r in results if r["valid"]),
        "invalid_count": sum(1 for r in results if not r["valid"]),
    }


@router.post("/deploy")
async def deploy_pipelines(request_body: dict):
    """Deploy all provided pipelines. Returns a group_id for status tracking."""
    pipelines = request_body.get("pipelines", [])
    if not pipelines:
        return JSONResponse({"error": "No pipelines provided"}, status_code=400)

    group_id = deploy_all(pipelines)
    return {"group_id": group_id, "pipeline_count": len(pipelines)}


@router.get("/deploy/{group_id}/status")
async def deployment_status(group_id: str):
    """Get current status of all pipelines in a deployment group."""
    records = get_deployment_group(group_id)
    if not records:
        return JSONResponse({"error": "Deployment group not found"}, status_code=404)

    total = len(records)
    completed = sum(1 for r in records if r.status in (DeployStatus.SUCCESS, DeployStatus.FAILED))
    succeeded = sum(1 for r in records if r.status == DeployStatus.SUCCESS)
    failed = sum(1 for r in records if r.status == DeployStatus.FAILED)
    running = sum(1 for r in records if r.status == DeployStatus.RUNNING)

    return {
        "group_id": group_id,
        "total": total,
        "completed": completed,
        "succeeded": succeeded,
        "failed": failed,
        "running": running,
        "pending": total - completed - running,
        "done": completed == total,
        "pipelines": [r.to_dict() for r in records],
    }


@router.get("/deploy/stages")
async def list_stages():
    """Return the ordered list of deployment stages for the frontend."""
    return {
        "stages": [
            {"id": s.value, "label": STAGE_LABELS[s]}
            for s in STAGE_ORDER
        ]
    }


@router.post("/deploy/execute")
async def execute_pipelines(request_body: dict):
    """
    Deploy and execute pipelines in one call. Streams SSE status updates
    including granular stage progress for each pipeline.
    """
    pipelines = request_body.get("pipelines", [])
    catalog = request_body.get("catalog", "")
    schema = request_body.get("schema", "")
    if not pipelines:
        return JSONResponse({"error": "No pipelines provided"}, status_code=400)

    group_id = deploy_all(pipelines)

    async def event_stream():
        stages_meta = [
            {"id": s.value, "label": STAGE_LABELS[s]}
            for s in STAGE_ORDER
            if s != DeployStage.QUEUED
        ]
        yield {
            "event": "start",
            "data": json.dumps({
                "group_id": group_id,
                "total": len(pipelines),
                "stages": stages_meta,
            }),
        }

        loop = asyncio.get_event_loop()
        records = get_deployment_group(group_id)

        for i, pipeline in enumerate(pipelines):
            target = pipeline.get("target_table", "unknown")
            ptype = pipeline.get("type", "unknown")

            if i < len(records):
                import time
                records[i].status = DeployStatus.RUNNING
                records[i].started_at = time.time()

            yield {
                "event": "pipeline_start",
                "data": json.dumps({
                    "index": i,
                    "target_table": target,
                    "pipeline_type": ptype,
                }),
            }

            stage_queue: queue.Queue = queue.Queue()

            def on_stage(rec_id: str, stage: DeployStage, label: str):
                stage_queue.put({
                    "rec_id": rec_id,
                    "stage": stage.value,
                    "stage_label": label,
                })

            import functools
            _deploy_fn = functools.partial(
                deploy_pipeline, pipeline, on_stage,
                catalog=catalog, schema=schema,
            )
            future = loop.run_in_executor(_executor, _deploy_fn)

            while not future.done():
                try:
                    stage_event = stage_queue.get_nowait()
                    yield {
                        "event": "pipeline_stage",
                        "data": json.dumps({
                            "index": i,
                            "target_table": target,
                            **stage_event,
                        }),
                    }
                except queue.Empty:
                    pass
                await asyncio.sleep(0.3)

            while not stage_queue.empty():
                stage_event = stage_queue.get_nowait()
                yield {
                    "event": "pipeline_stage",
                    "data": json.dumps({
                        "index": i,
                        "target_table": target,
                        **stage_event,
                    }),
                }

            result = future.result()

            if i < len(records):
                records[i].status = result.status
                records[i].finished_at = result.finished_at
                records[i].error = result.error
                records[i].row_count = result.row_count
                records[i].stage = result.stage
                records[i].stage_label = result.stage_label
                records[i].stages_completed = result.stages_completed
                records[i].executed_sql = result.executed_sql
                records[i].statement_id = result.statement_id

            yield {
                "event": "pipeline_complete",
                "data": json.dumps(result.to_dict()),
            }

        records = get_deployment_group(group_id)
        succeeded = sum(1 for r in records if r.status == DeployStatus.SUCCESS)
        failed = sum(1 for r in records if r.status == DeployStatus.FAILED)

        yield {
            "event": "done",
            "data": json.dumps({
                "group_id": group_id,
                "total": len(pipelines),
                "succeeded": succeeded,
                "failed": failed,
            }),
        }

    return EventSourceResponse(event_stream())
