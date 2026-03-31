from fastapi import APIRouter
from server.services import uc_explorer

router = APIRouter()


@router.get("/catalogs")
async def list_catalogs():
    return {"catalogs": uc_explorer.list_catalogs()}


@router.get("/catalogs/{catalog}/schemas")
async def list_schemas(catalog: str):
    return {"schemas": uc_explorer.list_schemas(catalog)}


@router.get("/catalogs/{catalog}/schemas/{schema}/tables")
async def list_tables(catalog: str, schema: str):
    return {"tables": uc_explorer.list_tables(catalog, schema)}


@router.get("/tables/{catalog}/{schema}/{table}")
async def get_table_schema(catalog: str, schema: str, table: str):
    full_name = f"{catalog}.{schema}.{table}"
    return uc_explorer.get_table_schema(full_name)
