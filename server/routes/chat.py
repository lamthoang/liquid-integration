import json
from fastapi import APIRouter, Request
from sse_starlette.sse import EventSourceResponse
from server.session import sessions
from server.agent.controller import run_agent

router = APIRouter()


@router.post("/chat")
async def chat(request: Request):
    body = await request.json()
    session_id = body.get("session_id")
    message = body.get("message", "")

    session = sessions.get_or_create(session_id)

    if body.get("target_schema"):
        session.target_schema = body["target_schema"]
    if body.get("source_catalog"):
        session.source_catalog = body["source_catalog"]
    if body.get("source_schema"):
        session.source_schema = body["source_schema"]

    async def event_stream():
        async for event in run_agent(session, message):
            event_type = event.get("type", "message")
            yield {
                "event": event_type,
                "data": json.dumps(event, default=str),
            }

    return EventSourceResponse(event_stream())


@router.post("/sessions")
async def create_session():
    session = sessions.create()
    return {"session_id": session.id, "phase": session.phase.value}


@router.get("/sessions/{session_id}")
async def get_session(session_id: str):
    session = sessions.get(session_id)
    if not session:
        return {"error": "Session not found"}, 404
    return {
        "session_id": session.id,
        "phase": session.phase.value,
        "has_target_schema": session.target_schema is not None,
        "source_catalog": session.source_catalog,
        "source_schema": session.source_schema,
        "has_gap_report": session.gap_report is not None,
        "pipeline_count": len(session.generated_pipelines),
        "message_count": len(session.messages),
    }


@router.get("/sessions/{session_id}/report")
async def get_report(session_id: str):
    session = sessions.get(session_id)
    if not session or not session.gap_report:
        return {"error": "No report available"}, 404
    return session.gap_report


@router.get("/sessions/{session_id}/pipelines")
async def get_pipelines(session_id: str):
    session = sessions.get(session_id)
    if not session:
        return {"error": "Session not found"}, 404
    return {"pipelines": session.generated_pipelines}
