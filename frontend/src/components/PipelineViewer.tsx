import type { Pipeline, DeploymentRecord, DeployStageId, ValidationResult } from "../types";
import { DEPLOY_STAGES_SQL, DEPLOY_STAGES_SDP } from "../types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Code2,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  Layers,
  Rocket,
  Loader2,
  X,
  Clock,
  FileText,
  Send,
  Server,
  Play,
  SearchCheck,
  CircleDot,
  ShieldCheck,
  AlertTriangle,
  CircleCheck,
  CircleX,
  Upload,
  GitBranch,
} from "lucide-react";
import { useState, useCallback } from "react";
import { useSessionStore } from "../stores/sessionStore";

const TYPE_CONFIG: Record<
  string,
  { label: string; description: string; icon: React.ElementType; color: string }
> = {
  sql_view: {
    label: "SQL View",
    description:
      "Creates a virtual view -- no data copy, always reflects latest source data",
    icon: Database,
    color: "border-blue-700 text-blue-400",
  },
  ctas: {
    label: "CTAS",
    description:
      "Creates a materialized table from a query -- snapshot of the data at creation time",
    icon: Layers,
    color: "border-cyan-700 text-cyan-400",
  },
  sdp: {
    label: "SDP Materialized View",
    description:
      "Spark Declarative Pipeline -- managed, refreshable materialized view with data quality constraints",
    icon: Layers,
    color: "border-green-700 text-green-400",
  },
};

const STAGE_ICONS: Record<DeployStageId, React.ElementType> = {
  queued: Clock,
  preparing_sql: FileText,
  uploading: Upload,
  creating_pipeline: GitBranch,
  submitting: Send,
  waiting_for_compute: Server,
  executing: Play,
  verifying: SearchCheck,
  done: Check,
};

function DeployStatusBadge({ status }: { status: DeploymentRecord["status"] }) {
  switch (status) {
    case "pending":
      return (
        <Badge variant="outline" className="text-[10px]">
          <Clock className="w-2.5 h-2.5 mr-1" />
          Pending
        </Badge>
      );
    case "running":
      return (
        <Badge
          variant="outline"
          className="text-[10px] border-yellow-700 text-yellow-400"
        >
          <Loader2 className="w-2.5 h-2.5 mr-1 animate-spin" />
          Running
        </Badge>
      );
    case "success":
      return (
        <Badge
          variant="outline"
          className="text-[10px] border-green-700 text-green-400"
        >
          <Check className="w-2.5 h-2.5 mr-1" />
          Success
        </Badge>
      );
    case "failed":
      return (
        <Badge
          variant="outline"
          className="text-[10px] border-red-700 text-red-400"
        >
          <X className="w-2.5 h-2.5 mr-1" />
          Failed
        </Badge>
      );
  }
}

function DeployStageTracker({
  deployment,
}: {
  deployment: DeploymentRecord;
}) {
  const completed = new Set(deployment.stages_completed || []);
  const currentStage = deployment.stage || "queued";
  const isFailed = deployment.status === "failed";
  const stages = deployment.pipeline_type === "sdp" ? DEPLOY_STAGES_SDP : DEPLOY_STAGES_SQL;

  return (
    <div className="mt-3 space-y-0">
      {stages.map((stage, idx) => {
        const isCompleted = completed.has(stage.id);
        const isCurrent = currentStage === stage.id && !isCompleted;
        const isActive = isCurrent && deployment.status === "running";
        const isFailPoint = isFailed && isCurrent;
        const isPending = !isCompleted && !isCurrent;
        const StageIcon = STAGE_ICONS[stage.id] || CircleDot;

        let dotColor = "bg-muted text-muted-foreground";
        let lineColor = "bg-muted";
        let labelColor = "text-muted-foreground";

        if (isCompleted) {
          dotColor = isFailed && stage.id === "done"
            ? "bg-red-900/50 text-red-400"
            : "bg-green-900/50 text-green-400";
          lineColor = "bg-green-800/60";
          labelColor = "text-muted-foreground";
        } else if (isActive) {
          dotColor = "bg-yellow-900/50 text-yellow-400 ring-1 ring-yellow-600/50";
          labelColor = "text-yellow-400 font-medium";
        } else if (isFailPoint) {
          dotColor = "bg-red-900/50 text-red-400 ring-1 ring-red-600/50";
          labelColor = "text-red-400 font-medium";
        }

        return (
          <div key={stage.id} className="flex items-stretch gap-2.5">
            <div className="flex flex-col items-center w-5">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-300 ${dotColor}`}
              >
                {isActive ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                ) : isCompleted ? (
                  stage.id === "done" && isFailed ? (
                    <X className="w-2.5 h-2.5" />
                  ) : (
                    <Check className="w-2.5 h-2.5" />
                  )
                ) : isFailPoint ? (
                  <X className="w-2.5 h-2.5" />
                ) : (
                  <StageIcon className="w-2.5 h-2.5" />
                )}
              </div>
              {idx < stages.length - 1 && (
                <div
                  className={`w-px flex-1 min-h-[12px] transition-colors duration-300 ${
                    isCompleted ? lineColor : "bg-muted"
                  }`}
                />
              )}
            </div>
            <span
              className={`text-[11px] leading-5 transition-colors duration-300 ${
                isPending ? "opacity-40" : ""
              } ${labelColor}`}
            >
              {stage.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ValidationBadge({ result }: { result: ValidationResult }) {
  if (result.valid) {
    return (
      <Badge
        variant="outline"
        className="text-[10px] border-green-700 text-green-400"
      >
        <CircleCheck className="w-2.5 h-2.5 mr-1" />
        Validated
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="text-[10px] border-red-700 text-red-400"
    >
      <CircleX className="w-2.5 h-2.5 mr-1" />
      Invalid
    </Badge>
  );
}

function PipelineCard({
  pipeline,
  index,
  deployment,
  validation,
}: {
  pipeline: Pipeline;
  index: number;
  deployment?: DeploymentRecord;
  validation?: ValidationResult;
}) {
  const [codeOpen, setCodeOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const config = TYPE_CONFIG[pipeline.type] || {
    label: pipeline.type,
    description: "",
    icon: Code2,
    color: "border-muted text-muted-foreground",
  };
  const Icon = config.icon;

  const copyCode = async () => {
    await navigator.clipboard.writeText(pipeline.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lineCount = pipeline.code.split("\n").length;
  const showStages =
    deployment &&
    (deployment.status === "running" || deployment.status === "success" || deployment.status === "failed") &&
    deployment.stages_completed &&
    deployment.stages_completed.length > 0;

  return (
    <Card
      className={
        deployment?.status === "running"
          ? "border-yellow-700/50"
          : deployment?.status === "success"
            ? "border-green-700/50"
            : deployment?.status === "failed"
              ? "border-red-700/50"
              : ""
      }
    >
      <CardContent className="p-0">
        <div className="px-4 py-3 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-card border flex items-center justify-center mt-0.5">
              {deployment?.status === "running" ? (
                <Loader2 className="w-4 h-4 animate-spin text-yellow-400" />
              ) : deployment?.status === "success" ? (
                <Check className="w-4 h-4 text-green-400" />
              ) : deployment?.status === "failed" ? (
                <X className="w-4 h-4 text-red-400" />
              ) : (
                <Icon className="w-4 h-4 text-primary" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-muted-foreground tabular-nums">
                  #{index + 1}
                </span>
                <span className="font-mono font-semibold text-sm">
                  {pipeline.target_table}
                </span>
                {validation && <ValidationBadge result={validation} />}
                {deployment && <DeployStatusBadge status={deployment.status} />}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <Badge
                  variant="outline"
                  className={`text-[10px] ${config.color}`}
                >
                  {config.label}
                </Badge>
                <Badge variant="secondary" className="text-[10px]">
                  {pipeline.language}
                </Badge>
                <span className="text-[10px] text-muted-foreground">
                  {lineCount} lines
                </span>
                {deployment?.duration_ms != null && (
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {(deployment.duration_ms / 1000).toFixed(1)}s
                  </span>
                )}
              </div>

              {deployment?.status === "running" && deployment.stage_label && (
                <p className="text-xs text-yellow-400 mt-1">
                  {deployment.stage_label}...
                </p>
              )}

              {deployment?.status === "success" &&
                deployment.row_count != null && (
                  <p className="text-xs text-green-400 mt-1">
                    {deployment.row_count.toLocaleString()} rows written
                  </p>
                )}

              {deployment?.status === "failed" && deployment.error && (
                <p className="text-xs text-red-400 mt-1 leading-relaxed">
                  {deployment.error.slice(0, 300)}
                </p>
              )}

              {validation && !validation.valid && validation.error && (
                <p className="text-xs text-red-400 mt-1 leading-relaxed">
                  {validation.error.slice(0, 400)}
                </p>
              )}

              {showStages && <DeployStageTracker deployment={deployment} />}
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="flex-shrink-0"
            onClick={copyCode}
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 mr-1 text-green-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3 h-3 mr-1" />
                Copy
              </>
            )}
          </Button>
        </div>

        <Collapsible open={codeOpen} onOpenChange={setCodeOpen}>
          <CollapsibleTrigger className="w-full px-4 py-1.5 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground border-t cursor-pointer transition-colors">
            {codeOpen ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
            {codeOpen ? "Hide code" : "Show code"}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="px-4 pb-4">
              <pre className="bg-muted rounded-lg p-4 text-xs font-mono overflow-x-auto max-h-[400px] overflow-y-auto leading-relaxed">
                <code>{pipeline.code}</code>
              </pre>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}

export default function PipelineViewer({
  pipelines,
}: {
  pipelines: Pipeline[];
}) {
  const sourceCatalog = useSessionStore((s) => s.sourceCatalog);
  const sourceSchema = useSessionStore((s) => s.sourceSchema);

  const [validations, setValidations] = useState<Record<string, ValidationResult>>({});
  const [validating, setValidating] = useState(false);
  const [validated, setValidated] = useState(false);
  const [allValid, setAllValid] = useState(false);

  const [deployments, setDeployments] = useState<
    Record<string, DeploymentRecord>
  >({});
  const [deploying, setDeploying] = useState(false);
  const [deployDone, setDeployDone] = useState(false);

  const validateAll = useCallback(async () => {
    if (validating) return;
    setValidating(true);
    setValidated(false);
    setAllValid(false);
    setDeployments({});
    setDeployDone(false);

    try {
      const res = await fetch("/api/deploy/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pipelines,
          catalog: sourceCatalog || "",
          schema: sourceSchema || "",
        }),
      });
      const data = await res.json();
      const results: ValidationResult[] = data.results || [];
      const byTable: Record<string, ValidationResult> = {};
      for (const r of results) {
        byTable[r.target_table] = r;
      }
      setValidations(byTable);
      setAllValid(data.all_valid === true);
      setValidated(true);
    } catch (err) {
      console.error("Validation error:", err);
    } finally {
      setValidating(false);
    }
  }, [pipelines, validating, sourceCatalog, sourceSchema]);

  const deployAll = useCallback(async () => {
    if (deploying) return;
    setDeploying(true);
    setDeployDone(false);

    const pending: Record<string, DeploymentRecord> = {};
    for (const p of pipelines) {
      pending[p.target_table] = {
        id: "",
        target_table: p.target_table,
        pipeline_type: p.type,
        status: "pending",
        stage: "queued",
        stage_label: "Queued",
        stages_completed: [],
        started_at: 0,
        finished_at: 0,
        duration_ms: null,
      };
    }
    setDeployments({ ...pending });

    try {
      const res = await fetch("/api/deploy/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pipelines,
          catalog: sourceCatalog || "",
          schema: sourceSchema || "",
        }),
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
          if (line.startsWith("event:")) continue;
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const event = JSON.parse(jsonStr);

            if (event.stage && event.target_table) {
              setDeployments((prev) => {
                const existing = prev[event.target_table];
                if (!existing) return prev;
                const stagesCompleted = [
                  ...(existing.stages_completed || []),
                ];
                if (!stagesCompleted.includes(event.stage)) {
                  stagesCompleted.push(event.stage);
                }
                return {
                  ...prev,
                  [event.target_table]: {
                    ...existing,
                    status: existing.status === "pending" ? "running" : existing.status,
                    stage: event.stage,
                    stage_label: event.stage_label || event.stage,
                    stages_completed: stagesCompleted,
                  },
                };
              });
            }

            if (event.status && event.target_table && event.pipeline_type) {
              if (
                event.status === "success" ||
                event.status === "failed"
              ) {
                setDeployments((prev) => ({
                  ...prev,
                  [event.target_table]: {
                    ...(prev[event.target_table] || {}),
                    ...event,
                    stages_completed: [
                      ...(prev[event.target_table]?.stages_completed || []),
                      ...(event.stages_completed || []),
                    ].filter(
                      (v: string, i: number, a: string[]) => a.indexOf(v) === i
                    ),
                  } as DeploymentRecord,
                }));
              }
            }

            if (
              event.index !== undefined &&
              event.target_table &&
              event.pipeline_type &&
              !event.status
            ) {
              setDeployments((prev) => ({
                ...prev,
                [event.target_table]: {
                  ...prev[event.target_table],
                  status: "running",
                  pipeline_type: event.pipeline_type,
                },
              }));
            }
          } catch {
            // skip malformed events
          }
        }
      }
    } catch (err) {
      console.error("Deploy error:", err);
    } finally {
      setDeploying(false);
      setDeployDone(true);
    }
  }, [pipelines, deploying, sourceCatalog, sourceSchema]);

  if (pipelines.length === 0) return null;

  const typeCounts = pipelines.reduce(
    (acc, p) => {
      acc[p.type] = (acc[p.type] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  const deploymentList = Object.values(deployments);
  const succeeded = deploymentList.filter((d) => d.status === "success").length;
  const failed = deploymentList.filter((d) => d.status === "failed").length;
  const completed = succeeded + failed;
  const total = pipelines.length;
  const deployPct = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="p-4 space-y-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Code2 className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-bold">Generated Pipelines</h2>
            <Badge variant="secondary">{pipelines.length}</Badge>
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={validateAll}
              disabled={validating || deploying}
              variant={validated ? "outline" : "default"}
              size="sm"
            >
              {validating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Validating...
                </>
              ) : validated && allValid ? (
                <>
                  <ShieldCheck className="w-4 h-4 mr-1.5 text-green-400" />
                  All Valid
                </>
              ) : validated && !allValid ? (
                <>
                  <AlertTriangle className="w-4 h-4 mr-1.5 text-red-400" />
                  {Object.values(validations).filter((v) => !v.valid).length} Failed
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 mr-1.5" />
                  Validate
                </>
              )}
            </Button>

            <Button
              onClick={deployAll}
              disabled={deploying || !allValid}
              variant={deployDone ? "outline" : "default"}
              size="sm"
              title={!validated ? "Validate pipelines first" : !allValid ? "Fix validation errors before deploying" : "Deploy all pipelines"}
            >
              {deploying ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Deploying...
                </>
              ) : deployDone ? (
                <>
                  <Check className="w-4 h-4 mr-1.5" />
                  {succeeded}/{total} Deployed
                </>
              ) : (
                <>
                  <Rocket className="w-4 h-4 mr-1.5" />
                  Deploy All
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          {Object.entries(typeCounts).map(([type, count]) => {
            const config = TYPE_CONFIG[type];
            return (
              <Badge
                key={type}
                variant="outline"
                className={`text-[10px] ${config?.color || ""}`}
              >
                {config?.label || type} x{count}
              </Badge>
            );
          })}
        </div>

        {validating && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Running EXPLAIN on all pipelines...</span>
            </div>
            <Progress value={0} className="h-1.5 animate-pulse" />
          </div>
        )}

        {validated && !validating && !deploying && !deployDone && (
          <Card
            className={
              allValid
                ? "border-l-4 border-l-green-500"
                : "border-l-4 border-l-red-500"
            }
          >
            <CardContent className="py-2.5 px-3 text-sm">
              {allValid ? (
                <span className="text-green-400">
                  All {pipelines.length} pipelines passed dry-run validation (EXPLAIN). Ready to deploy.
                </span>
              ) : (
                <span className="text-muted-foreground">
                  <span className="text-green-400">
                    {Object.values(validations).filter((v) => v.valid).length} valid
                  </span>
                  {" / "}
                  <span className="text-red-400">
                    {Object.values(validations).filter((v) => !v.valid).length} invalid
                  </span>
                  {" -- fix errors and re-validate before deploying."}
                </span>
              )}
            </CardContent>
          </Card>
        )}

        {deploying && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Deploying {completed} of {total} pipelines on serverless
              </span>
              <span className="tabular-nums">{deployPct}%</span>
            </div>
            <Progress value={deployPct} className="h-1.5" />
          </div>
        )}

        {deployDone && !deploying && (
          <Card
            className={
              failed > 0 ? "border-l-4 border-l-red-500" : "border-l-4 border-l-green-500"
            }
          >
            <CardContent className="py-2.5 px-3 text-sm">
              {failed === 0 ? (
                <span className="text-green-400">
                  All {succeeded} pipelines deployed successfully on serverless
                  compute.
                </span>
              ) : (
                <span className="text-muted-foreground">
                  <span className="text-green-400">{succeeded} succeeded</span>
                  {" / "}
                  <span className="text-red-400">{failed} failed</span>
                  {" out of "}{total} pipelines.
                </span>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <Separator />

      <div className="space-y-3">
        {pipelines.map((p, i) => (
          <PipelineCard
            key={p.target_table}
            pipeline={p}
            index={i}
            deployment={deployments[p.target_table]}
            validation={validations[p.target_table]}
          />
        ))}
      </div>
    </div>
  );
}
