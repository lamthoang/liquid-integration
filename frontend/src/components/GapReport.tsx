import type {
  GapReport as GapReportType,
  TableReport,
  ReportRisk,
  ReportAssumption,
} from "../types";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  BarChart3,
  AlertTriangle,
  ShieldAlert,
  Lightbulb,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import MappingTable from "./MappingTable";
import SourceFlow from "./SourceFlow";

export default function GapReport({ report }: { report: GapReportType }) {
  const { summary } = report;

  const coverageColor =
    summary.overall_coverage_pct >= 80
      ? "bg-green-500"
      : summary.overall_coverage_pct >= 50
        ? "bg-yellow-500"
        : "bg-red-500";

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-primary" />
        <h2 className="text-lg font-bold">Gap Analysis Report</h2>
      </div>

      {/* Summary Strip */}
      <div className="space-y-3">
        <Card>
          <CardContent className="pt-4 pb-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Overall Coverage</span>
              <span className="text-2xl font-bold tabular-nums">
                {summary.overall_coverage_pct}%
              </span>
            </div>
            <Progress
              value={summary.overall_coverage_pct}
              className={`h-2 [&>div]:${coverageColor}`}
            />
          </CardContent>
        </Card>

        <div className="grid grid-cols-3 gap-3">
          <MetricCard
            label="Direct Match"
            value={summary.mapped_columns}
            total={summary.total_columns}
            color="green"
          />
          <MetricCard
            label="Derivable"
            value={summary.derivable_columns}
            total={summary.total_columns}
            color="yellow"
          />
          <MetricCard
            label="Missing"
            value={summary.missing_columns}
            total={summary.total_columns}
            color="red"
          />
        </div>

        <div className="flex items-center gap-4 text-xs text-muted-foreground px-1">
          <span>{summary.target_tables} target tables</span>
          <span>{summary.total_columns} total columns</span>
          <span>{summary.source_tables_used} source tables referenced</span>
        </div>
      </div>

      <Separator />

      {/* Per-Table Mapping View */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Table Mappings
        </h3>

        <Accordion multiple className="space-y-3">
          {report.tables.map((table) => (
            <TableMappingCard key={table.target_table} table={table} />
          ))}
        </Accordion>
      </div>

      {/* Data Quality Alerts */}
      {report.data_quality_notes.length > 0 && (
        <>
          <Separator />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Data Quality Alerts
            </h3>
            {report.data_quality_notes.map((note, i) => {
              const borderColor =
                note.severity === "high"
                  ? "border-l-red-500"
                  : note.severity === "medium"
                    ? "border-l-yellow-500"
                    : "border-l-muted";
              return (
                <Card key={i} className={`border-l-4 ${borderColor}`}>
                  <CardContent className="py-2.5 px-3 flex items-center gap-2 text-sm">
                    <Badge
                      variant="outline"
                      className="font-mono text-[10px] shrink-0"
                    >
                      {note.table}
                    </Badge>
                    <span className="text-muted-foreground">{note.issue}</span>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Risks */}
      {report.risks && report.risks.length > 0 && (
        <>
          <Separator />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              Risks
              <Badge variant="outline" className="text-[10px]">
                {report.risks.length}
              </Badge>
            </h3>
            {report.risks.map((risk, i) => (
              <RiskCard key={i} risk={risk} />
            ))}
          </div>
        </>
      )}

      {/* Assumptions */}
      {report.assumptions && report.assumptions.length > 0 && (
        <>
          <Separator />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5" />
              Assumptions
              <Badge variant="outline" className="text-[10px]">
                {report.assumptions.length}
              </Badge>
            </h3>
            {report.assumptions.map((assumption, i) => (
              <AssumptionCard key={i} assumption={assumption} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  total,
  color,
}: {
  label: string;
  value: number;
  total: number;
  color: "green" | "yellow" | "red";
}) {
  const colorClasses = {
    green: "text-green-400",
    yellow: "text-yellow-400",
    red: "text-red-400",
  };

  return (
    <Card>
      <CardContent className="py-3 px-4 text-center">
        <div
          className={`text-2xl font-bold tabular-nums ${colorClasses[color]}`}
        >
          {value}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          {label}
          <span className="opacity-50"> / {total}</span>
        </div>
      </CardContent>
    </Card>
  );
}

const RISK_SEVERITY_CONFIG: Record<
  string,
  { border: string; badge: string; label: string }
> = {
  critical: {
    border: "border-l-red-600",
    badge: "border-red-700 text-red-400 bg-red-950/30",
    label: "Critical",
  },
  high: {
    border: "border-l-red-500",
    badge: "border-red-700 text-red-400",
    label: "High",
  },
  medium: {
    border: "border-l-yellow-500",
    badge: "border-yellow-700 text-yellow-400",
    label: "Medium",
  },
  low: {
    border: "border-l-muted",
    badge: "border-muted text-muted-foreground",
    label: "Low",
  },
};

function RiskCard({ risk }: { risk: ReportRisk }) {
  const config = RISK_SEVERITY_CONFIG[risk.severity] || RISK_SEVERITY_CONFIG.medium;

  return (
    <Card className={`border-l-4 ${config.border}`}>
      <CardContent className="py-3 px-4 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 flex-shrink-0 text-muted-foreground" />
            <span className="text-sm font-medium">{risk.title}</span>
          </div>
          <Badge variant="outline" className={`text-[10px] shrink-0 ${config.badge}`}>
            {config.label}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {risk.description}
        </p>
        {risk.mitigation && (
          <div className="flex items-start gap-2 bg-muted/50 rounded-md px-3 py-2">
            <ShieldCheck className="w-3.5 h-3.5 text-green-400 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              <span className="font-medium text-foreground">Mitigation: </span>
              {risk.mitigation}
            </p>
          </div>
        )}
        {risk.affected_tables && risk.affected_tables.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-muted-foreground">Affects:</span>
            {risk.affected_tables.map((t) => (
              <Badge key={t} variant="secondary" className="font-mono text-[10px]">
                {t}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AssumptionCard({ assumption }: { assumption: ReportAssumption }) {
  return (
    <Card className="border-l-4 border-l-blue-500/60">
      <CardContent className="py-3 px-4 space-y-2">
        <div className="flex items-start gap-2">
          <Lightbulb className="w-3.5 h-3.5 flex-shrink-0 text-blue-400 mt-0.5" />
          <span className="text-sm font-medium">{assumption.assumption}</span>
        </div>
        <div className="grid grid-cols-1 gap-1.5 pl-5">
          <p className="text-xs text-muted-foreground leading-relaxed">
            <span className="font-medium text-foreground">Rationale: </span>
            {assumption.rationale}
          </p>
          <p className="text-xs leading-relaxed">
            <span className="font-medium text-red-400">If wrong: </span>
            <span className="text-muted-foreground">
              {assumption.impact_if_wrong}
            </span>
          </p>
        </div>
        {assumption.affected_tables && assumption.affected_tables.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pl-5">
            <span className="text-[10px] text-muted-foreground">Affects:</span>
            {assumption.affected_tables.map((t) => (
              <Badge key={t} variant="secondary" className="font-mono text-[10px]">
                {t}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TableMappingCard({ table }: { table: TableReport }) {
  const [highlightedSource, setHighlightedSource] = useState<string | null>(
    null
  );

  const coverageColor =
    table.coverage_pct >= 80
      ? "text-green-400"
      : table.coverage_pct >= 50
        ? "text-yellow-400"
        : "text-red-400";

  const totalCols =
    table.mapped_count + table.derivable_count + table.missing_count;

  return (
    <AccordionItem
      value={table.target_table}
      className="border rounded-lg px-0"
    >
      <AccordionTrigger className="px-5 py-3.5 hover:no-underline">
        <div className="flex items-center justify-between w-full pr-2">
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-medium">
              {table.target_table}
            </span>
            <span className="text-xs text-muted-foreground">
              {totalCols} columns
            </span>
            <div className="flex gap-1">
              {table.mapped_count > 0 && (
                <Badge
                  variant="outline"
                  className="text-[10px] border-green-700 text-green-400 px-1.5"
                >
                  {table.mapped_count} direct
                </Badge>
              )}
              {table.derivable_count > 0 && (
                <Badge
                  variant="outline"
                  className="text-[10px] border-yellow-700 text-yellow-400 px-1.5"
                >
                  {table.derivable_count} transform
                </Badge>
              )}
              {table.missing_count > 0 && (
                <Badge
                  variant="outline"
                  className="text-[10px] border-red-700 text-red-400 px-1.5"
                >
                  {table.missing_count} missing
                </Badge>
              )}
            </div>
          </div>
          <span className={`text-lg font-bold tabular-nums ${coverageColor}`}>
            {table.coverage_pct}%
          </span>
        </div>
      </AccordionTrigger>
      <AccordionContent className="px-5 pb-5">
        <SourceFlow
          sources={table.source_tables_needed}
          target={table.target_table}
          highlightedSource={highlightedSource}
          onSourceClick={setHighlightedSource}
        />
        <Separator className="my-3" />
        <MappingTable
          columns={table.columns}
          highlightedSource={highlightedSource}
        />
      </AccordionContent>
    </AccordionItem>
  );
}
