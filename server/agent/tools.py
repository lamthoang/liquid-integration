"""Tool definitions for the AI agent's function calling interface."""

TOOL_DEFINITIONS = [
    {
        "type": "function",
        "function": {
            "name": "submit_exploration_plan",
            "description": "MUST be called as the very first tool call before any other tool. Declares the exploration plan with the total number of tool-call steps you intend to make. This lets the UI show accurate progress. Count every tool call you plan to make (list_tables, get_table_schema per table, profile_table per table, any run_sql_query calls, submit_gap_report, generate_pipelines).",
            "parameters": {
                "type": "object",
                "properties": {
                    "total_steps": {
                        "type": "integer",
                        "description": "Total number of tool calls you plan to make (excluding this plan call itself).",
                    },
                    "phases": {
                        "type": "array",
                        "description": "Ordered list of exploration phases with step descriptions.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {
                                    "type": "string",
                                    "description": "Phase name, e.g. Discovery, Schema Analysis, Data Profiling, Gap Analysis, Pipeline Generation",
                                },
                                "step_count": {
                                    "type": "integer",
                                    "description": "Number of tool calls in this phase.",
                                },
                                "steps": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                    "description": "Brief description of each step.",
                                },
                            },
                            "required": ["name", "step_count", "steps"],
                        },
                    },
                },
                "required": ["total_steps", "phases"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_catalogs",
            "description": "List all available catalogs in Unity Catalog. Use this to help the user choose a source catalog.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_schemas",
            "description": "List all schemas within a catalog.",
            "parameters": {
                "type": "object",
                "properties": {
                    "catalog": {
                        "type": "string",
                        "description": "The catalog name to list schemas from.",
                    }
                },
                "required": ["catalog"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_tables",
            "description": "List all tables and views within a schema. Returns table names, types, and comments.",
            "parameters": {
                "type": "object",
                "properties": {
                    "catalog": {"type": "string", "description": "Catalog name."},
                    "schema": {"type": "string", "description": "Schema name."},
                },
                "required": ["catalog", "schema"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_table_schema",
            "description": "Get detailed column metadata for a table: column names, types, comments, nullability. Use the full three-part name (catalog.schema.table).",
            "parameters": {
                "type": "object",
                "properties": {
                    "full_table_name": {
                        "type": "string",
                        "description": "Full table name in catalog.schema.table format.",
                    }
                },
                "required": ["full_table_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_sql_query",
            "description": "Execute a SQL query against the Databricks SQL warehouse. Use for sampling data, profiling columns, checking data quality, or running aggregations. Returns up to 50 rows.",
            "parameters": {
                "type": "object",
                "properties": {
                    "sql": {
                        "type": "string",
                        "description": "The SQL query to execute.",
                    }
                },
                "required": ["sql"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "profile_table",
            "description": "Run basic profiling on a table: row count and sample rows. Use the full three-part name.",
            "parameters": {
                "type": "object",
                "properties": {
                    "full_table_name": {
                        "type": "string",
                        "description": "Full table name in catalog.schema.table format.",
                    }
                },
                "required": ["full_table_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "profile_column",
            "description": "Profile a specific column: distinct count, null count, min/max, and sample values.",
            "parameters": {
                "type": "object",
                "properties": {
                    "full_table_name": {
                        "type": "string",
                        "description": "Full table name in catalog.schema.table format.",
                    },
                    "column_name": {
                        "type": "string",
                        "description": "Column name to profile.",
                    },
                },
                "required": ["full_table_name", "column_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "submit_gap_report",
            "description": "Submit the structured gap analysis report after exploring the source data. Call this once you have analyzed all target tables and determined column mappings, transformations needed, and missing data.",
            "parameters": {
                "type": "object",
                "properties": {
                    "column_mappings": {
                        "type": "array",
                        "description": "Array of column mapping objects.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "target_table": {"type": "string"},
                                "target_column": {"type": "string"},
                                "status": {
                                    "type": "string",
                                    "enum": ["mapped", "derivable", "missing"],
                                    "description": "mapped=direct column match, derivable=can be computed via transformation, missing=no source data",
                                },
                                "source_tables": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                },
                                "source_columns": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                },
                                "transformation": {
                                    "type": "string",
                                    "description": "SQL or description of the transformation needed. Empty for direct maps.",
                                },
                                "confidence": {
                                    "type": "number",
                                    "description": "Confidence score 0.0-1.0 for this mapping.",
                                },
                                "notes": {"type": "string"},
                            },
                            "required": ["target_table", "target_column", "status"],
                        },
                    },
                    "data_quality_notes": {
                        "type": "array",
                        "description": "Any data quality issues discovered.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "table": {"type": "string"},
                                "issue": {"type": "string"},
                                "severity": {
                                    "type": "string",
                                    "enum": ["low", "medium", "high"],
                                },
                            },
                        },
                    },
                    "risks": {
                        "type": "array",
                        "description": "Risks that could impact the integration. Include data freshness risks, transformation complexity, missing data implications, performance concerns, and anything that could cause issues in production.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "title": {
                                    "type": "string",
                                    "description": "Short risk title.",
                                },
                                "description": {
                                    "type": "string",
                                    "description": "Detailed explanation of the risk and its potential impact.",
                                },
                                "severity": {
                                    "type": "string",
                                    "enum": ["low", "medium", "high", "critical"],
                                },
                                "mitigation": {
                                    "type": "string",
                                    "description": "Suggested mitigation strategy.",
                                },
                                "affected_tables": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                    "description": "Target tables affected by this risk.",
                                },
                            },
                            "required": ["title", "description", "severity"],
                        },
                    },
                    "assumptions": {
                        "type": "array",
                        "description": "Assumptions made during the analysis. Be explicit about what you assumed about data semantics, update frequency, join keys, business logic, and anything not directly verifiable from the metadata alone.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "assumption": {
                                    "type": "string",
                                    "description": "The assumption statement.",
                                },
                                "rationale": {
                                    "type": "string",
                                    "description": "Why this assumption was made.",
                                },
                                "impact_if_wrong": {
                                    "type": "string",
                                    "description": "What happens if this assumption is incorrect.",
                                },
                                "affected_tables": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                    "description": "Target tables affected by this assumption.",
                                },
                            },
                            "required": ["assumption", "rationale", "impact_if_wrong"],
                        },
                    },
                },
                "required": ["column_mappings"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_pipelines",
            "description": "Generate SQL transformation pipelines for each target table. All pipelines must be pure SQL. Use sql_view for lightweight lookups, ctas for materialized snapshots, or sdp for managed materialized views with data quality expectations.",
            "parameters": {
                "type": "object",
                "properties": {
                    "pipelines": {
                        "type": "array",
                        "description": "Array of SQL pipeline specifications.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "target_table": {"type": "string"},
                                "pipeline_type": {
                                    "type": "string",
                                    "enum": ["sql_view", "ctas", "sdp"],
                                },
                                "sql_or_code": {
                                    "type": "string",
                                    "description": "The SELECT query for the transformation. Do not include CREATE VIEW/TABLE wrappers -- just the SELECT.",
                                },
                                "comment": {"type": "string"},
                                "expectations": {
                                    "type": "array",
                                    "description": "Data quality expectations (only for sdp pipelines). Each becomes a CONSTRAINT ... EXPECT clause.",
                                    "items": {
                                        "type": "object",
                                        "properties": {
                                            "name": {"type": "string", "description": "Constraint name, e.g. 'valid_amount'"},
                                            "condition": {"type": "string", "description": "SQL boolean expression, e.g. 'amount IS NOT NULL AND amount >= 0'"},
                                        },
                                        "required": ["name", "condition"],
                                    },
                                },
                            },
                            "required": ["target_table", "pipeline_type", "sql_or_code"],
                        },
                    },
                    "target_catalog": {"type": "string"},
                    "target_schema": {"type": "string"},
                },
                "required": ["pipelines", "target_catalog", "target_schema"],
            },
        },
    },
]
