"""Utility functions for comparing target schema tables to discovered source tables."""

from typing import Any


def compare_schemas(target_schema: dict, source_tables: list[dict]) -> dict:
    """
    Compare a target schema definition against discovered source tables.
    Returns a structured comparison with match scores and recommendations.
    This is a helper that pre-processes data for the LLM to refine.
    """
    target_tables = target_schema.get("tables", [])
    source_lookup = {t["name"]: t for t in source_tables if "columns" in t}

    results = []
    for target_table in target_tables:
        target_cols = {c["name"].lower(): c for c in target_table.get("columns", [])}

        best_matches = []
        for src_name, src_table in source_lookup.items():
            src_cols = {c["name"].lower(): c for c in src_table.get("columns", [])}
            overlap = set(target_cols.keys()) & set(src_cols.keys())
            if overlap:
                best_matches.append({
                    "source_table": src_table.get("full_name", src_name),
                    "matching_columns": list(overlap),
                    "match_count": len(overlap),
                    "source_total_columns": len(src_cols),
                })

        best_matches.sort(key=lambda x: x["match_count"], reverse=True)

        matched_cols = set()
        for m in best_matches:
            matched_cols.update(m["matching_columns"])

        unmatched = set(target_cols.keys()) - matched_cols

        results.append({
            "target_table": target_table.get("name"),
            "target_columns": list(target_cols.keys()),
            "target_column_count": len(target_cols),
            "potential_sources": best_matches[:5],
            "matched_columns": list(matched_cols),
            "unmatched_columns": list(unmatched),
            "coverage_pct": round(len(matched_cols) / max(len(target_cols), 1) * 100, 1),
        })

    return {
        "target_table_count": len(target_tables),
        "source_table_count": len(source_tables),
        "table_comparisons": results,
    }


def format_source_summary(source_tables: list[dict]) -> str:
    """Format source tables into a concise summary string for LLM context."""
    lines = []
    for t in source_tables:
        cols = t.get("columns", [])
        col_names = [c["name"] for c in cols[:20]]
        col_str = ", ".join(col_names)
        if len(cols) > 20:
            col_str += f", ... ({len(cols)} total)"
        comment = f" -- {t['comment']}" if t.get("comment") else ""
        lines.append(f"  {t.get('full_name', t['name'])} ({len(cols)} cols): [{col_str}]{comment}")
    return "\n".join(lines)


def format_target_summary(target_schema: dict) -> str:
    """Format target schema into a concise summary string for LLM context."""
    lines = []
    for t in target_schema.get("tables", []):
        cols = t.get("columns", [])
        col_strs = [f"{c['name']} ({c.get('type', 'STRING')})" for c in cols]
        desc = f" -- {t['description']}" if t.get("description") else ""
        lines.append(f"  {t['name']}: [{', '.join(col_strs)}]{desc}")
    return "\n".join(lines)
