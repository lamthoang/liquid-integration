"""Builds structured gap analysis reports from the agent's exploration results."""

from typing import Any


def build_report_structure(
    target_schema: dict,
    source_tables: list[dict],
    column_mappings: list[dict],
    data_quality_notes: list[dict] | None = None,
    risks: list[dict] | None = None,
    assumptions: list[dict] | None = None,
) -> dict:
    """
    Assemble a structured gap analysis report.

    column_mappings is expected from the LLM in the form:
    [
        {
            "target_table": "monthly_pnl",
            "target_column": "revenue_gross",
            "status": "mapped" | "derivable" | "missing",
            "source_tables": ["finance.revenue"],
            "source_columns": ["gross_revenue"],
            "transformation": "SUM(gross_revenue) GROUP BY month",
            "confidence": 0.95,
            "notes": "Direct aggregation from revenue table"
        },
        ...
    ]
    """
    tables_summary = {}
    for mapping in column_mappings:
        table_name = mapping.get("target_table", "unknown")
        if table_name not in tables_summary:
            tables_summary[table_name] = {
                "target_table": table_name,
                "columns": [],
                "mapped_count": 0,
                "derivable_count": 0,
                "missing_count": 0,
                "source_tables_needed": set(),
                "transformations_needed": [],
            }

        entry = tables_summary[table_name]
        entry["columns"].append(mapping)

        status = mapping.get("status", "missing")
        if status == "mapped":
            entry["mapped_count"] += 1
        elif status == "derivable":
            entry["derivable_count"] += 1
        else:
            entry["missing_count"] += 1

        for src in mapping.get("source_tables", []):
            entry["source_tables_needed"].add(src)

        if mapping.get("transformation"):
            entry["transformations_needed"].append({
                "column": mapping["target_column"],
                "transformation": mapping["transformation"],
            })

    for entry in tables_summary.values():
        total = entry["mapped_count"] + entry["derivable_count"] + entry["missing_count"]
        entry["coverage_pct"] = round(
            (entry["mapped_count"] + entry["derivable_count"]) / max(total, 1) * 100, 1
        )
        entry["source_tables_needed"] = list(entry["source_tables_needed"])

    overall_mapped = sum(e["mapped_count"] for e in tables_summary.values())
    overall_derivable = sum(e["derivable_count"] for e in tables_summary.values())
    overall_missing = sum(e["missing_count"] for e in tables_summary.values())
    overall_total = overall_mapped + overall_derivable + overall_missing

    return {
        "summary": {
            "target_tables": len(tables_summary),
            "total_columns": overall_total,
            "mapped_columns": overall_mapped,
            "derivable_columns": overall_derivable,
            "missing_columns": overall_missing,
            "overall_coverage_pct": round(
                (overall_mapped + overall_derivable) / max(overall_total, 1) * 100, 1
            ),
            "source_tables_used": len(source_tables),
        },
        "tables": list(tables_summary.values()),
        "data_quality_notes": data_quality_notes or [],
        "risks": risks or [],
        "assumptions": assumptions or [],
    }
