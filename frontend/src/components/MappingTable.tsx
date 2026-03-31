import type { ColumnMapping } from "../types";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface MappingTableProps {
  columns: ColumnMapping[];
  highlightedSource: string | null;
}

function StatusBadge({ mapping }: { mapping: ColumnMapping }) {
  const conf = mapping.confidence;
  const confLabel = conf !== undefined ? `${Math.round(conf * 100)}%` : null;

  const badge = (() => {
    switch (mapping.status) {
      case "mapped":
        return (
          <Badge
            variant="outline"
            className="border-green-700 text-green-400 text-[10px]"
          >
            Direct
          </Badge>
        );
      case "derivable":
        return (
          <Badge
            variant="outline"
            className="border-yellow-700 text-yellow-400 text-[10px]"
          >
            Transform
          </Badge>
        );
      case "missing":
        return (
          <Badge
            variant="outline"
            className="border-red-700 text-red-400 text-[10px]"
          >
            No Source
          </Badge>
        );
    }
  })();

  if (confLabel) {
    return (
      <Tooltip>
        <TooltipTrigger>{badge}</TooltipTrigger>
        <TooltipContent>
          <p>Confidence: {confLabel}</p>
        </TooltipContent>
      </Tooltip>
    );
  }

  return badge;
}

export default function MappingTable({
  columns,
  highlightedSource,
}: MappingTableProps) {
  return (
    <Table className="table-fixed w-full">
      <TableHeader>
        <TableRow>
          <TableHead className="w-[15%]">Target Column</TableHead>
          <TableHead className="w-[13%]">Source</TableHead>
          <TableHead className="w-[18%]">Transformation</TableHead>
          <TableHead className="w-[46%]">Logic</TableHead>
          <TableHead className="w-[8%] text-right">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {columns.map((col) => {
          const srcTables = col.source_tables || [];
          const srcCols = col.source_columns || [];
          const matchesHighlight =
            !highlightedSource ||
            srcTables.some((s) => s === highlightedSource);

          return (
            <TableRow
              key={`${col.target_table}-${col.target_column}`}
              className={cn(
                "transition-opacity",
                highlightedSource && !matchesHighlight && "opacity-25"
              )}
            >
              <TableCell className="font-mono text-xs font-medium align-top">
                {col.target_column}
              </TableCell>

              <TableCell className="font-mono text-xs text-muted-foreground align-top">
                {srcCols.length > 0 ? (
                  <div>
                    {srcTables.length > 0 && (
                      <div className="text-[10px] opacity-60">
                        {srcTables.map((t) => t.split(".").pop()).join(", ")}
                      </div>
                    )}
                    <div className="break-words">{srcCols.join(", ")}</div>
                  </div>
                ) : (
                  <span className="text-muted-foreground/40">--</span>
                )}
              </TableCell>

              <TableCell className="align-top">
                {col.transformation ? (
                  <code className="text-[11px] font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground leading-relaxed inline-block break-words whitespace-pre-wrap">
                    {col.transformation}
                  </code>
                ) : col.status === "mapped" ? (
                  <span className="text-xs text-muted-foreground/40">
                    direct mapping
                  </span>
                ) : (
                  <span className="text-muted-foreground/40">--</span>
                )}
              </TableCell>

              <TableCell className="align-top">
                <span className="text-xs text-muted-foreground leading-relaxed break-words whitespace-normal">
                  {col.notes
                    ? col.notes
                    : col.status === "mapped"
                      ? "Column maps directly with matching type and semantics"
                      : col.status === "missing"
                        ? "No matching source data found in the catalog"
                        : "--"}
                </span>
              </TableCell>

              <TableCell className="text-right align-top">
                <StatusBadge mapping={col} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
