import { useEffect, useRef, useCallback, useState } from "react";
import { useSessionStore } from "../stores/sessionStore";
import type { ExplorationStep, ExplorationPlan, Pipeline } from "../types";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Search,
  Table2,
  Database,
  Columns3,
  BarChart3,
  Code2,
  Loader2,
  Check,
  X,
  ChevronDown,
  ChevronRight,
  Play,
  Sparkles,
  FlaskConical,
  Zap,
  ListChecks,
} from "lucide-react";

const TOOL_META: Record<
  string,
  { label: string; icon: React.ElementType; group: string }
> = {
  list_catalogs: { label: "Listing catalogs", icon: Database, group: "discover" },
  list_schemas: { label: "Listing schemas", icon: Database, group: "discover" },
  list_tables: { label: "Discovering tables", icon: Table2, group: "discover" },
  get_table_schema: { label: "Analyzing schema", icon: Columns3, group: "analyze" },
  run_sql_query: { label: "Running query", icon: Search, group: "analyze" },
  profile_table: { label: "Profiling table", icon: BarChart3, group: "profile" },
  profile_column: { label: "Profiling column", icon: FlaskConical, group: "profile" },
  submit_gap_report: { label: "Building gap report", icon: Zap, group: "report" },
  generate_pipelines: { label: "Generating pipelines", icon: Code2, group: "pipeline" },
};

function humanizeStep(toolName: string, args: Record<string, unknown>): string {
  const meta = TOOL_META[toolName];
  if (!meta) return toolName;

  if (toolName === "get_table_schema" || toolName === "profile_table") {
    const name = String(args.full_table_name || "").split(".").pop();
    return `${meta.label}: ${name}`;
  }
  if (toolName === "profile_column") {
    const tbl = String(args.full_table_name || "").split(".").pop();
    return `${meta.label}: ${tbl}.${args.column_name}`;
  }
  if (toolName === "list_tables") {
    return `${meta.label} in ${args.catalog}.${args.schema}`;
  }
  if (toolName === "run_sql_query") {
    const sql = String(args.sql || "").slice(0, 60);
    return `Query: ${sql}${String(args.sql || "").length > 60 ? "..." : ""}`;
  }
  return meta.label;
}

function StepIcon({
  toolName,
  status,
}: {
  toolName: string;
  status: ExplorationStep["status"];
}) {
  const meta = TOOL_META[toolName];
  const Icon = meta?.icon || Search;

  if (status === "running") {
    return <Loader2 className="w-4 h-4 animate-spin text-primary" />;
  }
  if (status === "error") {
    return <X className="w-4 h-4 text-red-400" />;
  }
  return <Icon className="w-4 h-4 text-green-400" />;
}

function StepResult({ step }: { step: ExplorationStep }) {
  const [open, setOpen] = useState(false);

  if (!step.result) return null;

  const result = step.result;
  let summary: string | null = null;

  if (step.toolName === "list_tables") {
    const tables = result.tables as { name: string }[] | undefined;
    if (tables) summary = `Found ${tables.length} tables`;
  } else if (step.toolName === "get_table_schema") {
    const cols = result.columns as unknown[] | undefined;
    if (cols) summary = `${cols.length} columns`;
  } else if (step.toolName === "profile_table") {
    const rc = result.row_count;
    if (rc !== undefined) summary = `${Number(rc).toLocaleString()} rows`;
  } else if (step.toolName === "submit_gap_report") {
    const report = result.report as { summary?: { overall_coverage_pct?: number } } | undefined;
    if (report?.summary?.overall_coverage_pct !== undefined) {
      summary = `Coverage: ${report.summary.overall_coverage_pct}%`;
    }
  } else if (step.toolName === "generate_pipelines") {
    const r = result.result as { pipelines?: unknown[] } | undefined;
    if (r?.pipelines) summary = `${r.pipelines.length} pipelines generated`;
  }

  return (
    <div className="mt-1">
      {summary && (
        <span className="text-[11px] text-muted-foreground">{summary}</span>
      )}
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="text-[10px] text-muted-foreground/60 hover:text-muted-foreground flex items-center gap-0.5 cursor-pointer mt-0.5">
          {open ? (
            <ChevronDown className="w-3 h-3" />
          ) : (
            <ChevronRight className="w-3 h-3" />
          )}
          raw data
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="text-[10px] font-mono bg-muted rounded p-2 mt-1 max-h-40 overflow-auto whitespace-pre-wrap">
            {JSON.stringify(result, null, 2).slice(0, 3000)}
          </pre>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

function StickyProgress({
  steps,
  plan,
  isStreaming,
}: {
  steps: ExplorationStep[];
  plan: ExplorationPlan | null;
  isStreaming: boolean;
}) {
  const rawCompleted = steps.filter((s) => s.status === "complete").length;
  const totalPlanned = plan?.total_steps ?? steps.length;
  const completed = Math.min(rawCompleted, totalPlanned);
  const pct = totalPlanned > 0 ? Math.min(Math.round((rawCompleted / totalPlanned) * 100), 100) : 0;

  const phaseProgress = plan?.phases.map((phase) => {
    const phaseTools = new Set<string>();
    if (phase.name.toLowerCase().includes("discover")) {
      phaseTools.add("list_catalogs");
      phaseTools.add("list_schemas");
      phaseTools.add("list_tables");
    } else if (phase.name.toLowerCase().includes("schema") || phase.name.toLowerCase().includes("analy")) {
      phaseTools.add("get_table_schema");
      phaseTools.add("run_sql_query");
    } else if (phase.name.toLowerCase().includes("profil")) {
      phaseTools.add("profile_table");
      phaseTools.add("profile_column");
      phaseTools.add("run_sql_query");
    } else if (phase.name.toLowerCase().includes("gap") || phase.name.toLowerCase().includes("report")) {
      phaseTools.add("submit_gap_report");
    } else if (phase.name.toLowerCase().includes("pipeline")) {
      phaseTools.add("generate_pipelines");
    }

    let doneInPhase = 0;
    let totalInPhase = phase.step_count;

    for (const s of steps) {
      if (phaseTools.has(s.toolName) && s.status === "complete") {
        doneInPhase++;
      }
    }

    doneInPhase = Math.min(doneInPhase, totalInPhase);

    return {
      name: phase.name,
      done: doneInPhase,
      total: totalInPhase,
      complete: doneInPhase >= totalInPhase,
    };
  });

  return (
    <div className="sticky top-0 z-20 bg-background/95 backdrop-blur-sm border-b pb-4 pt-4 px-6 -mx-6">
      <div className="max-w-3xl mx-auto space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground flex items-center gap-1.5">
            <ListChecks className="w-4 h-4" />
            {completed} of {totalPlanned} steps complete
          </span>
          <span className="font-bold tabular-nums">{pct}%</span>
        </div>
        <Progress value={pct} className="h-2" />

        {phaseProgress && phaseProgress.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {phaseProgress.map((p) => {
              const isActive = !p.complete && p.done > 0;
              return (
                <Badge
                  key={p.name}
                  variant={p.complete ? "default" : "outline"}
                  className={`text-[10px] ${
                    isActive
                      ? "border-yellow-700 text-yellow-400"
                      : p.complete
                        ? ""
                        : "opacity-50"
                  }`}
                >
                  {isActive && (
                    <Loader2 className="w-2.5 h-2.5 mr-1 animate-spin" />
                  )}
                  {p.complete && <Check className="w-2.5 h-2.5 mr-1" />}
                  {p.name} {p.done}/{p.total}
                </Badge>
              );
            })}
          </div>
        )}

        {!phaseProgress && steps.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {(() => {
              const groups: Record<string, { label: string; count: number; done: number }> = {
                discover: { label: "Discovery", count: 0, done: 0 },
                analyze: { label: "Analysis", count: 0, done: 0 },
                profile: { label: "Profiling", count: 0, done: 0 },
                report: { label: "Report", count: 0, done: 0 },
                pipeline: { label: "Pipelines", count: 0, done: 0 },
              };
              for (const s of steps) {
                const group = TOOL_META[s.toolName]?.group || "analyze";
                const g = groups[group];
                if (g) {
                  g.count++;
                  if (s.status === "complete") g.done++;
                }
              }
              return Object.values(groups)
                .filter((g) => g.count > 0)
                .map((g) => (
                  <Badge
                    key={g.label}
                    variant={g.done === g.count ? "default" : "outline"}
                    className="text-[10px]"
                  >
                    {g.label} {g.done}/{g.count}
                  </Badge>
                ));
            })()}
          </div>
        )}

        {isStreaming && pct === 100 && (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin" />
            Wrapping up...
          </p>
        )}
      </div>
    </div>
  );
}

export default function ExplorationView() {
  const {
    sessionId,
    setSessionId,
    targetSchema,
    sourceCatalog,
    sourceSchema,
    explorationSteps,
    explorationPlan,
    aiInsights,
    isStreaming,
    setIsStreaming,
    addExplorationStep,
    completeExplorationStep,
    setExplorationPlan,
    addAiInsight,
    setGapReport,
    setPipelines,
    setPhase,
    setSidePanel,
  } = useSessionStore();

  const bottomRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [explorationSteps, aiInsights]);

  const runExploration = useCallback(async () => {
    if (isStreaming || startedRef.current) return;
    startedRef.current = true;
    setIsStreaming(true);

    const body: Record<string, unknown> = {
      session_id: sessionId,
      message:
        "Explore the source data and analyze how well it maps to my target schema. " +
        "Start by listing all available tables, then analyze their schemas, profile the data, " +
        "and finally submit a comprehensive gap report with column mappings and transformations. " +
        "After the gap report, generate the transformation pipelines.",
    };
    if (targetSchema) body.target_schema = targetSchema;
    if (sourceCatalog) body.source_catalog = sourceCatalog;
    if (sourceSchema) body.source_schema = sourceSchema;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const reader = res.body?.getReader();
      if (!reader) return;

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const event = JSON.parse(jsonStr);

            if (event.type === "message" && event.content) {
              addAiInsight(event.content);
            }

            if (event.type === "plan" && event.data) {
              setExplorationPlan(event.data as ExplorationPlan);
            }

            if (event.type === "tool_call") {
              if (event.name === "submit_exploration_plan") continue;
              const step: ExplorationStep = {
                id: crypto.randomUUID(),
                label: humanizeStep(event.name, event.arguments || {}),
                toolName: event.name,
                args: event.arguments || {},
                status: "running",
                timestamp: Date.now(),
              };
              addExplorationStep(step);
            }

            if (event.type === "tool_result") {
              if (event.name === "submit_exploration_plan") continue;
              completeExplorationStep(event.name, event.result || {});
            }

            if (event.type === "report" && event.data) {
              setGapReport(event.data);
            }

            if (event.type === "pipelines" && event.data) {
              const pData = event.data as {
                pipelines?: unknown[];
                result?: { pipelines?: unknown[] };
              };
              setPipelines(
                (pData.pipelines || pData.result?.pipelines || []) as Pipeline[]
              );
            }

            if (!sessionId && event.session_id) {
              setSessionId(event.session_id);
            }
          } catch {
            // skip malformed SSE
          }
        }
      }
    } catch (err) {
      addAiInsight(
        `Error: ${err instanceof Error ? err.message : "Connection failed"}`
      );
    } finally {
      setIsStreaming(false);
    }
  }, [
    sessionId,
    targetSchema,
    sourceCatalog,
    sourceSchema,
    isStreaming,
    setIsStreaming,
    addExplorationStep,
    completeExplorationStep,
    setExplorationPlan,
    addAiInsight,
    setGapReport,
    setPipelines,
    setSessionId,
  ]);

  const hasStarted = explorationSteps.length > 0 || explorationPlan !== null || isStreaming;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {hasStarted && (
        <StickyProgress
          steps={explorationSteps}
          plan={explorationPlan}
          isStreaming={isStreaming}
        />
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto p-6 space-y-6">
          {!hasStarted && (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
              <div className="p-4 bg-primary/10 rounded-2xl mb-6">
                <Sparkles className="w-10 h-10 text-primary" />
              </div>
              <h2 className="text-2xl font-bold mb-2">Ready to Explore</h2>
              <p className="text-muted-foreground max-w-md mb-2">
                Target schema{" "}
                <strong className="text-foreground">
                  {targetSchema?.name}
                </strong>{" "}
                will be analyzed against source{" "}
                <strong className="font-mono text-foreground">
                  {sourceCatalog}.{sourceSchema}
                </strong>
              </p>
              <p className="text-sm text-muted-foreground mb-6 max-w-md">
                The AI will discover tables, analyze schemas, profile data
                quality, map columns to your target, and generate transformation
                pipelines.
              </p>
              <Button size="lg" onClick={runExploration}>
                <Play className="w-4 h-4 mr-2" />
                Start Exploration
              </Button>
            </div>
          )}

          {hasStarted && (
            <>
              {explorationPlan && (
                <Card className="border-primary/30">
                  <CardContent className="py-3 px-4">
                    <div className="flex items-center gap-2 mb-2">
                      <ListChecks className="w-4 h-4 text-primary" />
                      <span className="text-sm font-semibold">Exploration Plan</span>
                      <Badge variant="secondary" className="text-[10px]">
                        {explorationPlan.total_steps} steps
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                      {explorationPlan.phases.map((phase) => (
                        <div key={phase.name} className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {phase.name}
                          </span>
                          <span className="opacity-60">
                            ({phase.step_count} steps)
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              <div className="relative">
                <div className="absolute left-[19px] top-0 bottom-0 w-px bg-border" />

                <div className="space-y-1">
                  {explorationSteps.map((step, idx) => {
                    const insightBefore = aiInsights[idx];

                    return (
                      <div key={step.id}>
                        {insightBefore && idx === 0 && (
                          <div className="pl-10 pb-2">
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {insightBefore.slice(0, 300)}
                            </p>
                          </div>
                        )}

                        <div className="flex gap-3 items-start">
                          <div className="relative z-10 flex-shrink-0 w-10 h-10 rounded-lg bg-card border flex items-center justify-center">
                            <StepIcon
                              toolName={step.toolName}
                              status={step.status}
                            />
                          </div>

                          <Card className="flex-1 overflow-hidden">
                            <CardContent className="py-2.5 px-3">
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-medium">
                                  {step.label}
                                </span>
                                <div className="flex items-center gap-2">
                                  {step.durationMs !== undefined && (
                                    <span className="text-[10px] text-muted-foreground tabular-nums">
                                      {(step.durationMs / 1000).toFixed(1)}s
                                    </span>
                                  )}
                                  {step.status === "running" && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] border-yellow-700 text-yellow-400"
                                    >
                                      running
                                    </Badge>
                                  )}
                                  {step.status === "complete" && (
                                    <Check className="w-3.5 h-3.5 text-green-400" />
                                  )}
                                  {step.status === "error" && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] border-red-700 text-red-400"
                                    >
                                      error
                                    </Badge>
                                  )}
                                </div>
                              </div>
                              <StepResult step={step} />
                            </CardContent>
                          </Card>
                        </div>
                      </div>
                    );
                  })}

                  {isStreaming && (
                    <div className="flex gap-3 items-center pl-1">
                      <div className="relative z-10 flex-shrink-0 w-10 h-10 rounded-lg bg-card border flex items-center justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      </div>
                      <span className="text-sm text-muted-foreground">
                        AI is working...
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {!isStreaming && explorationSteps.length > 0 && (
                <>
                  <Separator />
                  {aiInsights.length > 0 && (
                    <Card>
                      <CardContent className="py-3 px-4">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                          AI Analysis Summary
                        </h4>
                        <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                          {aiInsights[aiInsights.length - 1]?.slice(0, 1000)}
                        </p>
                      </CardContent>
                    </Card>
                  )}
                </>
              )}

              <div ref={bottomRef} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
