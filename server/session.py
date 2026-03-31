import uuid
from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class SessionPhase(str, Enum):
    CONFIGURATION = "configuration"
    EXPLORATION = "exploration"
    REPORT = "report"
    PIPELINE = "pipeline"


@dataclass
class Session:
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    phase: SessionPhase = SessionPhase.CONFIGURATION
    target_schema: dict | None = None
    source_catalog: str | None = None
    source_schema: str | None = None
    messages: list[dict] = field(default_factory=list)
    gap_report: dict | None = None
    generated_pipelines: list[dict] = field(default_factory=list)
    exploration_context: dict[str, Any] = field(default_factory=dict)
    exploration_plan: dict | None = None


class SessionManager:
    def __init__(self):
        self._sessions: dict[str, Session] = {}

    def create(self) -> Session:
        session = Session()
        self._sessions[session.id] = session
        return session

    def get(self, session_id: str) -> Session | None:
        return self._sessions.get(session_id)

    def get_or_create(self, session_id: str | None) -> Session:
        if session_id and session_id in self._sessions:
            return self._sessions[session_id]
        return self.create()


sessions = SessionManager()
