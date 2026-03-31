import { Badge } from "@/components/ui/badge";
import { ArrowRight } from "lucide-react";

interface SourceFlowProps {
  sources: string[];
  target: string;
  highlightedSource: string | null;
  onSourceClick: (source: string | null) => void;
}

export default function SourceFlow({
  sources,
  target,
  highlightedSource,
  onSourceClick,
}: SourceFlowProps) {
  if (sources.length === 0) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap py-2">
      <div className="flex flex-col gap-1">
        {sources.map((s) => {
          const short = s.split(".").pop() || s;
          const active = highlightedSource === s;
          return (
            <button
              key={s}
              onClick={() => onSourceClick(active ? null : s)}
              className="text-left"
            >
              <Badge
                variant={active ? "default" : "outline"}
                className="font-mono text-[11px] cursor-pointer transition-colors"
              >
                {short}
              </Badge>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-center justify-center px-2">
        <ArrowRight className="w-4 h-4 text-muted-foreground" />
      </div>

      <Badge variant="default" className="font-mono text-xs px-3 py-1">
        {target}
      </Badge>
    </div>
  );
}
