from databricks.sdk import WorkspaceClient
from server.config import get_workspace_client


def list_catalogs() -> list[dict]:
    w = get_workspace_client()
    return [
        {
            "name": c.name,
            "catalog_type": str(c.catalog_type) if c.catalog_type else None,
            "comment": c.comment,
            "owner": c.owner,
        }
        for c in w.catalogs.list()
        if c.name not in ("system", "information_schema")
    ]


def list_schemas(catalog: str) -> list[dict]:
    w = get_workspace_client()
    return [
        {
            "name": s.name,
            "full_name": s.full_name,
            "comment": s.comment,
            "owner": s.owner,
        }
        for s in w.schemas.list(catalog_name=catalog)
        if s.name != "information_schema"
    ]


def list_tables(catalog: str, schema: str) -> list[dict]:
    w = get_workspace_client()
    return [
        {
            "name": t.name,
            "full_name": t.full_name,
            "table_type": str(t.table_type) if t.table_type else None,
            "comment": t.comment,
        }
        for t in w.tables.list(catalog_name=catalog, schema_name=schema)
    ]


def get_table_schema(full_table_name: str) -> dict:
    w = get_workspace_client()
    table = w.tables.get(full_table_name)
    columns = []
    if table.columns:
        for col in table.columns:
            columns.append({
                "name": col.name,
                "type_name": str(col.type_name) if col.type_name else None,
                "type_text": col.type_text,
                "comment": col.comment,
                "nullable": col.nullable,
                "position": col.position,
            })
    return {
        "name": table.name,
        "full_name": table.full_name,
        "table_type": str(table.table_type) if table.table_type else None,
        "comment": table.comment,
        "columns": columns,
        "row_count": table.properties.get("delta.rowCount") if table.properties else None,
    }


def get_multiple_table_schemas(catalog: str, schema: str) -> list[dict]:
    tables = list_tables(catalog, schema)
    results = []
    for t in tables:
        try:
            results.append(get_table_schema(t["full_name"]))
        except Exception as e:
            results.append({
                "name": t["name"],
                "full_name": t["full_name"],
                "error": str(e),
            })
    return results
