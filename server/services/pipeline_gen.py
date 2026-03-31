"""Generates transformation pipeline code (SQL) based on the gap report.

All pipelines are pure SQL. SDP (Spark Declarative Pipelines) uses the SQL
syntax: CREATE OR REFRESH MATERIALIZED VIEW with CONSTRAINT expectations.
"""


def generate_sql_view(
    target_table: str,
    target_catalog: str,
    target_schema: str,
    source_sql: str,
    comment: str = "",
) -> dict:
    ddl = f"""CREATE OR REPLACE VIEW {target_catalog}.{target_schema}.{target_table}
AS
{source_sql};"""
    if comment:
        ddl = f"-- {comment}\n{ddl}"
    return {
        "type": "sql_view",
        "target_table": target_table,
        "code": ddl,
        "language": "sql",
    }


def generate_ctas(
    target_table: str,
    target_catalog: str,
    target_schema: str,
    source_sql: str,
    comment: str = "",
) -> dict:
    ddl = f"""CREATE OR REPLACE TABLE {target_catalog}.{target_schema}.{target_table}
AS
{source_sql};"""
    if comment:
        ddl = f"-- {comment}\n{ddl}"
    return {
        "type": "ctas",
        "target_table": target_table,
        "code": ddl,
        "language": "sql",
    }


def generate_sdp_pipeline(
    target_table: str,
    target_catalog: str,
    target_schema: str,
    source_sql: str,
    comment: str = "",
    expectations: list[dict] | None = None,
) -> dict:
    """Generate a Spark Declarative Pipeline using pure SQL syntax."""
    constraint_lines = ""
    if expectations:
        for exp in expectations:
            constraint_lines += f"\n  CONSTRAINT {exp['name']} EXPECT ({exp['condition']})"

    safe_comment = comment.replace("'", "\\'") if comment else ""

    fqn = f"{target_catalog}.{target_schema}.{target_table}"
    ddl = f"CREATE OR REFRESH MATERIALIZED VIEW {fqn}"
    if safe_comment:
        ddl += f"\n  COMMENT '{safe_comment}'"
    if constraint_lines:
        ddl += constraint_lines
    ddl += f"\nAS\n{source_sql};"

    if comment:
        ddl = f"-- {comment}\n{ddl}"

    return {
        "type": "sdp",
        "target_table": target_table,
        "code": ddl,
        "language": "sql",
    }


def wrap_pipeline_collection(pipelines: list[dict], target_schema_name: str) -> dict:
    return {
        "target_schema": target_schema_name,
        "pipeline_count": len(pipelines),
        "pipelines": pipelines,
        "types_used": list({p["type"] for p in pipelines}),
    }
