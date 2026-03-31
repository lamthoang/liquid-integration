import { create } from "zustand";
import type {
  TargetSchema,
  ChatMessage,
  GapReport,
  Pipeline,
  ExplorationStep,
  ExplorationPlan,
} from "../types";

interface SessionState {
  sessionId: string | null;
  phase: "configuration" | "exploration" | "report" | "pipeline";
  targetSchema: TargetSchema | null;
  sourceCatalog: string | null;
  sourceSchema: string | null;
  messages: ChatMessage[];
  gapReport: GapReport | null;
  pipelines: Pipeline[];
  isStreaming: boolean;
  sidePanel: "schema" | "report" | "pipelines" | null;

  explorationSteps: ExplorationStep[];
  explorationPlan: ExplorationPlan | null;
  aiInsights: string[];

  setSessionId: (id: string) => void;
  setPhase: (phase: SessionState["phase"]) => void;
  setTargetSchema: (schema: TargetSchema | null) => void;
  setSourceCatalog: (catalog: string) => void;
  setSourceSchema: (schema: string) => void;
  addMessage: (msg: ChatMessage) => void;
  updateLastAssistantMessage: (content: string) => void;
  setGapReport: (report: GapReport) => void;
  setPipelines: (pipelines: Pipeline[]) => void;
  setIsStreaming: (v: boolean) => void;
  setSidePanel: (panel: SessionState["sidePanel"]) => void;

  addExplorationStep: (step: ExplorationStep) => void;
  completeExplorationStep: (
    toolName: string,
    result: Record<string, unknown>
  ) => void;
  setExplorationPlan: (plan: ExplorationPlan) => void;
  addAiInsight: (text: string) => void;
  clearExploration: () => void;

  reset: () => void;
}

const initialState = {
  sessionId: null,
  phase: "configuration" as const,
  targetSchema: null,
  sourceCatalog: null,
  sourceSchema: null,
  messages: [],
  gapReport: null,
  pipelines: [],
  isStreaming: false,
  sidePanel: null,
  explorationSteps: [],
  explorationPlan: null,
  aiInsights: [],
};

export const useSessionStore = create<SessionState>((set) => ({
  ...initialState,

  setSessionId: (id) => set({ sessionId: id }),
  setPhase: (phase) => set({ phase }),
  setTargetSchema: (schema) => set({ targetSchema: schema }),
  setSourceCatalog: (catalog) => set({ sourceCatalog: catalog }),
  setSourceSchema: (schema) => set({ sourceSchema: schema }),
  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),
  updateLastAssistantMessage: (content) =>
    set((s) => {
      const msgs = [...s.messages];
      const lastIdx = msgs.findLastIndex(
        (m: ChatMessage) => m.role === "assistant"
      );
      if (lastIdx >= 0) {
        msgs[lastIdx] = { ...msgs[lastIdx], content };
      }
      return { messages: msgs };
    }),
  setGapReport: (report) =>
    set({ gapReport: report, phase: "report", sidePanel: "report" }),
  setPipelines: (pipelines) =>
    set({ pipelines, phase: "pipeline", sidePanel: "pipelines" }),
  setIsStreaming: (v) => set({ isStreaming: v }),
  setSidePanel: (panel) => set({ sidePanel: panel }),

  addExplorationStep: (step) =>
    set((s) => ({ explorationSteps: [...s.explorationSteps, step] })),

  completeExplorationStep: (toolName, result) =>
    set((s) => {
      const steps = [...s.explorationSteps];
      for (let i = steps.length - 1; i >= 0; i--) {
        if (steps[i].toolName === toolName && steps[i].status === "running") {
          steps[i] = {
            ...steps[i],
            status: "complete",
            result,
            durationMs: Date.now() - steps[i].timestamp,
          };
          break;
        }
      }
      return { explorationSteps: steps };
    }),

  setExplorationPlan: (plan) => set({ explorationPlan: plan }),

  addAiInsight: (text) =>
    set((s) => {
      const insights = [...s.aiInsights];
      if (
        insights.length > 0 &&
        insights[insights.length - 1].length < 500
      ) {
        insights[insights.length - 1] += text;
      } else {
        insights.push(text);
      }
      return { aiInsights: insights };
    }),

  clearExploration: () => set({ explorationSteps: [], explorationPlan: null, aiInsights: [] }),

  reset: () => set(initialState),
}));
