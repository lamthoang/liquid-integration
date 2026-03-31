import json
import os
import yaml
from fastapi import APIRouter, UploadFile, File
from pydantic import BaseModel

router = APIRouter()

SCHEMAS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "schemas")


@router.get("/schemas/templates")
async def list_templates():
    templates = []
    if os.path.exists(SCHEMAS_DIR):
        for filename in sorted(os.listdir(SCHEMAS_DIR)):
            if filename.endswith(".json"):
                filepath = os.path.join(SCHEMAS_DIR, filename)
                with open(filepath) as f:
                    schema = json.load(f)
                templates.append({
                    "id": filename.replace(".json", ""),
                    "name": schema.get("name", filename),
                    "description": schema.get("description", ""),
                    "table_count": len(schema.get("tables", [])),
                })
    return {"templates": templates}


@router.get("/schemas/templates/{template_id}")
async def get_template(template_id: str):
    filepath = os.path.join(SCHEMAS_DIR, f"{template_id}.json")
    if not os.path.exists(filepath):
        return {"error": "Template not found"}, 404
    with open(filepath) as f:
        return json.load(f)


class CustomSchemaInput(BaseModel):
    content: str
    format: str = "json"  # json, yaml, or ddl


@router.post("/schemas/parse")
async def parse_custom_schema(input: CustomSchemaInput):
    """Parse a custom schema definition (JSON, YAML, or DDL) into the standard format."""
    try:
        if input.format == "json":
            schema = json.loads(input.content)
        elif input.format == "yaml":
            schema = yaml.safe_load(input.content)
        elif input.format == "ddl":
            schema = _parse_ddl(input.content)
        else:
            return {"error": f"Unsupported format: {input.format}"}
        return {"schema": schema}
    except Exception as e:
        return {"error": f"Failed to parse schema: {str(e)}"}


def _parse_ddl(ddl: str) -> dict:
    """Basic DDL parser that extracts table and column definitions."""
    tables = []
    current_table = None
    columns = []

    for line in ddl.split("\n"):
        line = line.strip().rstrip(",")
        if not line or line.startswith("--"):
            continue

        upper = line.upper()
        if "CREATE TABLE" in upper or "CREATE OR REPLACE TABLE" in upper:
            if current_table and columns:
                tables.append({"name": current_table, "columns": columns})
            parts = line.split()
            name_idx = next(
                (i for i, p in enumerate(parts) if p.upper() == "TABLE"), -1
            )
            if name_idx >= 0 and name_idx + 1 < len(parts):
                current_table = parts[name_idx + 1].strip("(`").split(".")[-1]
            columns = []
        elif current_table and not upper.startswith((")", "CREATE", "PRIMARY", "FOREIGN", "UNIQUE", "INDEX", "CONSTRAINT")):
            parts = line.strip().split(None, 2)
            if len(parts) >= 2:
                col_name = parts[0].strip("`\"")
                col_type = parts[1].strip(",").upper()
                columns.append({"name": col_name, "type": col_type})

    if current_table and columns:
        tables.append({"name": current_table, "columns": columns})

    return {"name": "Custom Schema", "description": "Parsed from DDL", "tables": tables}
