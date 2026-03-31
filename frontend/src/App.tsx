import { useSessionStore } from "./stores/sessionStore";
import ConfigPanel from "./components/ConfigPanel";
import ExplorationView from "./components/ExplorationView";
import GapReport from "./components/GapReport";
import PipelineViewer from "./components/PipelineViewer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Database,
  FileBarChart,
  Code2,
  Layers,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import { useState } from "react";

type PanelView = "schema" | "report" | "pipelines" | null;

export default function App() {
  const {
    phase,
    sidePanel,
    setSidePanel,
    gapReport,
    pipelines,
    targetSchema,
    sourceCatalog,
    sourceSchema,
  } = useSessionStore();

  const [expanded, setExpanded] = useState<"report" | "pipelines" | null>(null);

  const configured =
    targetSchema !== null &&
    sourceCatalog !== null &&
    sourceSchema != null &&
    sourceSchema !== "";

  const phases = [
    { key: "configuration", label: "Configure" },
    { key: "exploration", label: "Explore" },
    { key: "report", label: "Report" },
    { key: "pipeline", label: "Pipelines" },
  ];
  const currentIdx = phases.findIndex((p) => p.key === phase);

  const togglePanel = (panel: PanelView) => {
    if (expanded) {
      setExpanded(null);
      setSidePanel(null);
      return;
    }
    if (sidePanel === panel) {
      setSidePanel(null);
    } else {
      setSidePanel(panel);
    }
  };

  const expandPanel = () => {
    if (sidePanel === "report" || sidePanel === "pipelines") {
      setExpanded(sidePanel);
      setSidePanel(null);
    }
  };

  const collapseExpanded = () => {
    if (expanded) {
      setSidePanel(expanded);
      setExpanded(null);
    }
  };

  const mainContent = (() => {
    if (expanded === "report" && gapReport) {
      return (
        <div className="h-full flex flex-col">
          <div className="flex items-center justify-between px-6 py-2 border-b bg-card">
            <div className="flex items-center gap-2">
              <FileBarChart className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium">Gap Analysis Report</span>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={collapseExpanded}>
                <Minimize2 className="w-3.5 h-3.5 mr-1" />
                Side Panel
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExpanded(null)}
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
          <ScrollArea className="flex-1">
            <GapReport report={gapReport} />
          </ScrollArea>
        </div>
      );
    }

    if (expanded === "pipelines" && pipelines.length > 0) {
      return (
        <div className="h-full flex flex-col">
          <div className="flex items-center justify-between px-6 py-2 border-b bg-card">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium">Generated Pipelines</span>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={collapseExpanded}>
                <Minimize2 className="w-3.5 h-3.5 mr-1" />
                Side Panel
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExpanded(null)}
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
          <ScrollArea className="flex-1">
            <PipelineViewer pipelines={pipelines} />
          </ScrollArea>
        </div>
      );
    }

    if (phase === "configuration") {
      return (
        <ScrollArea className="h-full">
          <ConfigPanel />
        </ScrollArea>
      );
    }
    return <ExplorationView />;
  })();

  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
      <header className="flex items-center justify-between px-6 py-3 border-b">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary text-primary-foreground rounded-lg">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Liquid Integration</h1>
            <p className="text-xs text-muted-foreground">
              GenAI Data Integration Assistant
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1">
            {phases.map((p, i) => (
              <div key={p.key} className="flex items-center gap-1">
                <Badge
                  variant={i <= currentIdx ? "default" : "outline"}
                  className="text-[11px] px-2 py-0.5"
                >
                  {p.label}
                </Badge>
                {i < phases.length - 1 && (
                  <Separator
                    orientation="horizontal"
                    className={`w-3 ${i < currentIdx ? "bg-primary" : ""}`}
                  />
                )}
              </div>
            ))}
          </div>

          <Separator orientation="vertical" className="h-6" />

          <div className="flex gap-1">
            <Button
              variant={sidePanel === "schema" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => togglePanel("schema")}
            >
              <Database className="w-4 h-4 mr-1.5" />
              Config
            </Button>
            <Button
              variant={
                sidePanel === "report" || expanded === "report"
                  ? "secondary"
                  : "ghost"
              }
              size="sm"
              disabled={!gapReport}
              onClick={() => togglePanel("report")}
            >
              <FileBarChart className="w-4 h-4 mr-1.5" />
              Report
            </Button>
            <Button
              variant={
                sidePanel === "pipelines" || expanded === "pipelines"
                  ? "secondary"
                  : "ghost"
              }
              size="sm"
              disabled={pipelines.length === 0}
              onClick={() => togglePanel("pipelines")}
            >
              <Code2 className="w-4 h-4 mr-1.5" />
              Pipelines
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0">{mainContent}</div>

        {sidePanel && !expanded && (
          <div className="w-[560px] border-l flex flex-col">
            {(sidePanel === "report" || sidePanel === "pipelines") && (
              <div className="flex items-center justify-between px-3 py-1.5 border-b bg-card">
                <span className="text-xs text-muted-foreground">
                  {sidePanel === "report"
                    ? "Gap Analysis Report"
                    : "Generated Pipelines"}
                </span>
                <div className="flex gap-0.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={expandPanel}
                    title="Expand to full view"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={() => setSidePanel(null)}
                    title="Close panel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}
            <ScrollArea className="flex-1">
              {sidePanel === "schema" && <ConfigPanel inline />}
              {sidePanel === "report" && gapReport && (
                <GapReport report={gapReport} />
              )}
              {sidePanel === "pipelines" && pipelines.length > 0 && (
                <PipelineViewer pipelines={pipelines} />
              )}
            </ScrollArea>
          </div>
        )}
      </div>
    </div>
  );
}
