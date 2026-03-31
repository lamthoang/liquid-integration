"""Main agent controller: runs the Claude tool-calling loop."""

import json
import asyncio
from typing import AsyncGenerator

from server.llm import chat_completion, normalize_tool_calls
from server.session import Session, SessionPhase
from server.services import uc_explorer, sql_executor
from server.services.report_builder import build_report_structure
from server.services.pipeline_gen import (
    generate_sql_view,
    generate_ctas,
    generate_sdp_pipeline,
    wrap_pipeline_collection,
)
from server.services.schema_matcher import format_source_summary, format_target_summary
from .tools import TOOL_DEFINITIONS
from .prompts import SYSTEM_PROMPT, EXPLORATION_CONTEXT_PROMPT
from .sql_agent import refine_sql

MAX_TOOL_ROUNDS = 20
MAX_TOOL_CALLS = 50
PLAN_OVERSHOOT_GRACE = 5


def _execute_tool(name: str, args: dict, session: Session) -> dict:
    """Execute a tool call and return the result."""
    if name == "submit_exploration_plan":
        session.exploration_plan = {
            "total_steps": args.get("total_steps", 0),
            "phases": args.get("phases", []),
        }
        return {"status": "plan_accepted", "total_steps": args.get("total_steps", 0)}

    elif name == "list_catalogs":
        return {"catalogs": uc_explorer.list_catalogs()}

    elif name == "list_schemas":
        return {"schemas": uc_explorer.list_schemas(args["catalog"])}

    elif name == "list_tables":
        return {"tables": uc_explorer.list_tables(args["catalog"], args["schema"])}

    elif name == "get_table_schema":
        result = uc_explorer.get_table_schema(args["full_table_name"])
        session.exploration_context[args["full_table_name"]] = result
        return result

    elif name == "run_sql_query":
        return sql_executor.execute_sql(args["sql"])

    elif name == "profile_table":
        return sql_executor.profile_table(args["full_table_name"])

    elif name == "profile_column":
        return sql_executor.profile_column(args["full_table_name"], args["column_name"])

    elif name == "submit_gap_report":
        source_tables = list(session.exploration_context.values())
        report = build_report_structure(
            target_schema=session.target_schema or {},
            source_tables=source_tables,
            column_mappings=args.get("column_mappings", []),
            data_quality_notes=args.get("data_quality_notes"),
            risks=args.get("risks"),
            assumptions=args.get("assumptions"),
        )
        session.gap_report = report
        session.phase = SessionPhase.REPORT
        return {"status": "report_submitted", "report": report}

    elif name == "generate_pipelines":
        return {"status": "deferred_to_async", "_deferred": True}


    return {"error": f"Unknown tool: {name}"}


async def _async_generate_pipelines(args: dict, session: Session) -> dict:
    """Generate pipelines using the SQL sub-agent to refine each query."""
    import logging
    log = logging.getLogger(__name__)

    target_cat = args.get("target_catalog", session.source_catalog or "")
    target_sch = args.get("target_schema", "finance_reporting")
    source_cat = session.source_catalog or target_cat
    source_sch = session.source_schema or ""

    pipelines = []
    for p in args.get("pipelines", []):
        ptype = p.get("pipeline_type", "sql_view")
        target_table = p.get("target_table", "")
        comment = p.get("comment", "")
        expectations = p.get("expectations")

        try:
            refined_sql = await refine_sql(
                pipeline_spec=p,
                source_catalog=source_cat,
                source_schema=source_sch,
                target_catalog=target_cat,
                target_schema=target_sch,
                exploration_context=session.exploration_context,
            )
            log.info("SQL sub-agent refined query for %s (%d chars)", target_table, len(refined_sql))
        except Exception as e:
            log.warning("SQL sub-agent failed for %s: %s -- using original", target_table, e)
            refined_sql = p.get("sql_or_code", "")

        if ptype == "sql_view":
            pipelines.append(generate_sql_view(
                target_table, target_cat, target_sch, refined_sql, comment,
            ))
        elif ptype == "ctas":
            pipelines.append(generate_ctas(
                target_table, target_cat, target_sch, refined_sql, comment,
            ))
        elif ptype == "sdp":
            pipelines.append(generate_sdp_pipeline(
                target_table, target_cat, target_sch, refined_sql, comment, expectations,
            ))
        else:
            pipelines.append(generate_sql_view(
                target_table, target_cat, target_sch, refined_sql, comment,
            ))

    result = wrap_pipeline_collection(pipelines, target_sch)
    session.generated_pipelines = pipelines
    session.phase = SessionPhase.PIPELINE
    return {"status": "pipelines_generated", "result": result}


def _build_context_message(session: Session) -> str:
    target_name = session.target_schema.get("name", "Unknown") if session.target_schema else "Not set"
    target_tables = ""
    if session.target_schema:
        target_tables = ", ".join(
            t.get("name", "") for t in session.target_schema.get("tables", [])
        )

    additional = ""
    if session.exploration_context:
        explored = list(session.exploration_context.keys())
        additional = f"Tables explored so far: {', '.join(explored)}"

    if session.gap_report:
        summary = session.gap_report.get("summary", {})
        additional += f"\nGap report submitted: {summary.get('overall_coverage_pct', 0)}% coverage"

    return EXPLORATION_CONTEXT_PROMPT.format(
        catalog=session.source_catalog or "Not set",
        schema=session.source_schema or "Not set",
        target_name=target_name,
        target_tables=target_tables or "Not set",
        phase=session.phase.value,
        additional_context=additional,
    )


async def run_agent(
    session: Session,
    user_message: str,
) -> AsyncGenerator[dict, None]:
    """
    Run the agent loop. Yields event dicts for SSE streaming:
    - {"type": "message", "content": "..."} for text chunks
    - {"type": "tool_call", "name": "...", "arguments": {...}} when calling a tool
    - {"type": "tool_result", "name": "...", "result": {...}} tool results
    - {"type": "report", "data": {...}} gap analysis report
    - {"type": "pipelines", "data": {...}} generated pipelines
    - {"type": "done"} when complete
    """
    session.messages.append({"role": "user", "content": user_message})

    context_msg = _build_context_message(session)
    system_messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "system", "content": context_msg},
    ]

    if session.target_schema:
        target_summary = format_target_summary(session.target_schema)
        system_messages.append({
            "role": "system",
            "content": f"Target schema definition:\n{target_summary}",
        })

    messages_for_llm = system_messages + session.messages

    total_tool_calls = 0
    plan_total = (session.exploration_plan or {}).get("total_steps", 0)
    wrap_up_injected = False

    for _round in range(MAX_TOOL_ROUNDS):
        if total_tool_calls >= MAX_TOOL_CALLS:
            yield {"type": "message", "content": "Reached tool call limit. Finalizing."}
            break

        response = await chat_completion(messages_for_llm, tools=TOOL_DEFINITIONS)

        raw_content = None
        raw_tool_calls = None
        if isinstance(response, dict):
            raw_content = response.get("content")
            raw_tool_calls = response.get("tool_calls")
        else:
            raw_content = response.content
            raw_tool_calls = response.tool_calls

        if raw_content:
            yield {"type": "message", "content": raw_content}
            session.messages.append({"role": "assistant", "content": raw_content})

        tool_calls = normalize_tool_calls(raw_tool_calls)
        if not tool_calls:
            break

        assistant_msg = {"role": "assistant", "content": raw_content or ""}
        tc_list = []
        for tc in tool_calls:
            tc_list.append({
                "id": tc.id,
                "type": "function",
                "function": {"name": tc.function.name, "arguments": tc.function.arguments},
            })
        assistant_msg["tool_calls"] = tc_list

        if raw_content and session.messages and session.messages[-1].get("role") == "assistant":
            session.messages[-1] = assistant_msg
        else:
            session.messages.append(assistant_msg)
        messages_for_llm.append(assistant_msg)

        for tc in tool_calls:
            tool_name = tc.function.name
            try:
                tool_args = tc.function.parsed_arguments
            except (json.JSONDecodeError, Exception):
                tool_args = {}

            total_tool_calls += 1

            yield {"type": "tool_call", "name": tool_name, "arguments": tool_args}

            if tool_name == "generate_pipelines":
                yield {"type": "message", "content": "Refining SQL with specialized Databricks SQL agent..."}
                try:
                    result = await _async_generate_pipelines(tool_args, session)
                except Exception as e:
                    result = {"error": str(e)}
            else:
                try:
                    result = _execute_tool(tool_name, tool_args, session)
                except Exception as e:
                    result = {"error": str(e)}

            yield {"type": "tool_result", "name": tool_name, "result": result}

            if tool_name == "submit_exploration_plan":
                plan_total = (session.exploration_plan or {}).get("total_steps", 0)
                yield {"type": "plan", "data": session.exploration_plan}

            if tool_name == "submit_gap_report" and "report" in result:
                yield {"type": "report", "data": result["report"]}

            if tool_name == "generate_pipelines" and "result" in result:
                yield {"type": "pipelines", "data": result["result"]}

            tool_response = {
                "role": "tool",
                "tool_call_id": tc.id,
                "content": json.dumps(result, default=str),
            }
            session.messages.append(tool_response)
            messages_for_llm.append(tool_response)

        if (
            plan_total > 0
            and total_tool_calls >= plan_total + PLAN_OVERSHOOT_GRACE
            and not wrap_up_injected
            and session.phase not in (SessionPhase.REPORT, SessionPhase.PIPELINE)
        ):
            wrap_up_msg = {
                "role": "system",
                "content": (
                    "You have exceeded your planned step count. STOP exploring immediately. "
                    "With the data you have gathered so far, call submit_gap_report NOW, "
                    "then call generate_pipelines. Do not make any more exploration calls."
                ),
            }
            messages_for_llm.append(wrap_up_msg)
            session.messages.append(wrap_up_msg)
            wrap_up_injected = True

    yield {"type": "done"}
