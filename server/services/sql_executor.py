import time
from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementState
from server.config import get_workspace_client, get_warehouse_id

MAX_ROWS = 50


def execute_sql(sql: str, warehouse_id: str | None = None, max_rows: int = MAX_ROWS) -> dict:
    w = get_workspace_client()
    wh_id = warehouse_id or get_warehouse_id()

    response = w.statement_execution.execute_statement(
        warehouse_id=wh_id,
        statement=sql,
        wait_timeout="30s",
    )

    if response.status and response.status.state == StatementState.SUCCEEDED:
        columns = []
        if response.manifest and response.manifest.schema and response.manifest.schema.columns:
            columns = [
                {"name": c.name, "type": str(c.type_name) if c.type_name else None}
                for c in response.manifest.schema.columns
            ]

        rows = []
        if response.result and response.result.data_array:
            rows = response.result.data_array[:max_rows]

        total_rows = 0
        if response.manifest:
            total_rows = response.manifest.total_row_count or len(rows)

        return {
            "status": "success",
            "columns": columns,
            "rows": rows,
            "total_rows": total_rows,
            "truncated": total_rows > max_rows,
        }

    error_msg = ""
    if response.status and response.status.error:
        error_msg = response.status.error.message or str(response.status.error)

    return {
        "status": "error",
        "error": error_msg or "Query failed",
        "state": str(response.status.state) if response.status else "UNKNOWN",
    }


def profile_table(full_table_name: str) -> dict:
    """Run basic profiling queries on a table: row count, null rates, sample rows."""
    count_result = execute_sql(f"SELECT COUNT(*) as cnt FROM {full_table_name}")
    row_count = 0
    if count_result["status"] == "success" and count_result["rows"]:
        row_count = int(count_result["rows"][0][0] or 0)

    sample_result = execute_sql(f"SELECT * FROM {full_table_name} LIMIT 5")

    return {
        "table": full_table_name,
        "row_count": row_count,
        "sample": sample_result,
    }


def profile_column(full_table_name: str, column_name: str) -> dict:
    """Profile a specific column: distinct count, null count, min/max, sample values."""
    sql = f"""
    SELECT
        COUNT(*) as total_rows,
        COUNT(DISTINCT `{column_name}`) as distinct_count,
        SUM(CASE WHEN `{column_name}` IS NULL THEN 1 ELSE 0 END) as null_count,
        MIN(`{column_name}`) as min_val,
        MAX(`{column_name}`) as max_val
    FROM {full_table_name}
    """
    stats = execute_sql(sql)

    sample_sql = f"""
    SELECT DISTINCT `{column_name}`
    FROM {full_table_name}
    WHERE `{column_name}` IS NOT NULL
    LIMIT 10
    """
    samples = execute_sql(sample_sql)

    return {
        "table": full_table_name,
        "column": column_name,
        "stats": stats,
        "sample_values": samples,
    }
