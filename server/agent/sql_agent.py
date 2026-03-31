"""Specialized SQL sub-agent for generating validated Databricks SQL.

The exploration agent decides WHAT to build (target table, pipeline type,
column mappings). This sub-agent takes that specification and writes
production-quality Databricks SQL, with dialect-specific knowledge that
the general-purpose agent lacks.
"""

import json
from server.llm import chat_completion

SQL_AGENT_SYSTEM_PROMPT = """You are a Databricks SQL expert. Your ONLY job is to write a single, correct SELECT query given a specification.

## Databricks SQL dialect rules

- Use backticks for identifiers with special characters: `catalog`.`schema`.`table`
- Three-part names are required: catalog.schema.table
- CAST syntax: CAST(col AS type) -- standard SQL
- String concatenation: CONCAT(a, b) or a || b
- Date formatting: DATE_FORMAT(col, 'yyyy-MM-dd')
- Fiscal quarter from integer: CONCAT('Q', CAST(quarter_col AS STRING))
- NVL(a, b) or COALESCE(a, b) for null handling
- Window functions: ROW_NUMBER() OVER (PARTITION BY ... ORDER BY ...)
- Aggregate with GROUP BY -- every non-aggregated SELECT column must appear in GROUP BY
- CASE WHEN ... THEN ... ELSE ... END for conditional logic
- CURRENT_TIMESTAMP() for current time
- DATEDIFF(endDate, startDate) returns integer days
- For percentage: ROUND(numerator * 100.0 / NULLIF(denominator, 0), 2)
- LEFT JOIN / INNER JOIN with ON clause (not USING, unless columns have identical names)
- UNION ALL (not UNION unless dedup is needed)
- Do NOT use CTEs with column lists: WITH cte AS (SELECT ...) -- not WITH cte(col1, col2)
- Do NOT use LATERAL, CROSS APPLY, or PIVOT unless specifically asked
- Do NOT prefix column names with table aliases when there is no ambiguity
- ARRAY, MAP, and STRUCT types are supported
- EXPLODE(array_col) to flatten arrays
- Do NOT use CREATE, INSERT, UPDATE, DELETE, or any DDL/DML -- ONLY write a SELECT

## Rules

1. Output ONLY the SELECT query -- no explanation, no markdown, no code fences
2. The query must be syntactically valid Databricks SQL
3. Use fully qualified three-part table names (catalog.schema.table)
4. Include column aliases that match the target column names exactly
5. Handle NULLs defensively with COALESCE where appropriate
6. Add comments (-- inline) only for non-obvious logic
"""


async def refine_sql(
    pipeline_spec: dict,
    source_catalog: str,
    source_schema: str,
    target_catalog: str,
    target_schema: str,
    exploration_context: dict | None = None,
) -> str:
    """Take a pipeline specification from the exploration agent and produce clean SQL.

    Returns the refined SELECT query.
    """
    target_table = pipeline_spec.get("target_table", "")
    pipeline_type = pipeline_spec.get("pipeline_type", "sql_view")
    raw_sql = pipeline_spec.get("sql_or_code", "")
    comment = pipeline_spec.get("comment", "")
    expectations = pipeline_spec.get("expectations", [])

    context_summary = ""
    if exploration_context:
        tables_info = []
        for table_name, info in exploration_context.items():
            cols = info.get("columns", [])
            col_list = ", ".join(
                f"{c.get('name', '?')} ({c.get('type_text', '?')})"
                for c in cols[:20]
            )
            tables_info.append(f"  {table_name}: [{col_list}]")
        context_summary = "Available source tables and columns:\n" + "\n".join(tables_info)

    user_msg = f"""Write a SELECT query for the following pipeline:

Target table: {target_catalog}.{target_schema}.{target_table}
Pipeline type: {pipeline_type}
Source catalog: {source_catalog}
Source schema: {source_schema}

Description: {comment}

The exploration agent drafted this SQL (may contain errors -- rewrite if needed):
```
{raw_sql}
```

{context_summary}

{f"Data quality expectations to keep in mind (for reference, NOT as SQL constraints):" if expectations else ""}
{json.dumps(expectations, indent=2) if expectations else ""}

Remember: Output ONLY the SELECT query. No DDL, no explanation, no markdown fences.
All table references must use fully qualified names: {source_catalog}.{source_schema}.table_name
"""

    messages = [
        {"role": "system", "content": SQL_AGENT_SYSTEM_PROMPT},
        {"role": "user", "content": user_msg},
    ]

    response = await chat_completion(messages, tools=None)

    content = ""
    if isinstance(response, dict):
        content = response.get("content", "")
    else:
        content = response.content or ""

    sql = content.strip()
    if sql.startswith("```"):
        lines = sql.split("\n")
        lines = [l for l in lines if not l.strip().startswith("```")]
        sql = "\n".join(lines).strip()

    return sql
