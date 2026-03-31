import { useState, useRef, useEffect } from "react";
import { useSessionStore } from "../stores/sessionStore";
import type { ChatMessage } from "../types";
import MessageBubble from "./MessageBubble";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Loader2, Sparkles } from "lucide-react";

export default function Chat() {
  const {
    sessionId,
    setSessionId,
    messages,
    addMessage,
    updateLastAssistantMessage,
    isStreaming,
    setIsStreaming,
    targetSchema,
    sourceCatalog,
    sourceSchema,
    setGapReport,
    setPipelines,
  } = useSessionStore();

  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      timestamp: Date.now(),
    };
    addMessage(userMsg);
    setInput("");
    setIsStreaming(true);

    const body: Record<string, unknown> = {
      session_id: sessionId,
      message: text,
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
      let assistantContent = "";
      let assistantMsgAdded = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data:")) {
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const event = JSON.parse(jsonStr);

              if (event.type === "message" && event.content) {
                assistantContent += event.content;
                if (!assistantMsgAdded) {
                  addMessage({
                    id: crypto.randomUUID(),
                    role: "assistant",
                    content: assistantContent,
                    timestamp: Date.now(),
                  });
                  assistantMsgAdded = true;
                } else {
                  updateLastAssistantMessage(assistantContent);
                }
              }

              if (event.type === "tool_call") {
                addMessage({
                  id: crypto.randomUUID(),
                  role: "tool",
                  content: `Calling \`${event.name}\`...`,
                  toolName: event.name,
                  toolArgs: event.arguments,
                  timestamp: Date.now(),
                });
              }

              if (event.type === "tool_result") {
                addMessage({
                  id: crypto.randomUUID(),
                  role: "tool",
                  content: `\`${event.name}\` completed`,
                  toolName: event.name,
                  toolResult: event.result,
                  timestamp: Date.now(),
                });
                assistantContent = "";
                assistantMsgAdded = false;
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
                  (pData.pipelines || pData.result?.pipelines || []) as any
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
      }
    } catch (err) {
      addMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        content: `Error: ${err instanceof Error ? err.message : "Connection failed"}`,
        timestamp: Date.now(),
      });
    } finally {
      setIsStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const configured = targetSchema && sourceCatalog && sourceSchema;

  return (
    <div className="flex flex-col h-full">
      <ScrollArea className="flex-1 px-6 py-4">
        <div className="space-y-4">
          {messages.length === 0 && configured && (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
              <Sparkles className="w-10 h-10 text-primary mb-4" />
              <h3 className="text-lg font-semibold mb-2">Ready to Explore</h3>
              <p className="text-sm text-muted-foreground max-w-md mb-4">
                Your target schema <strong>{targetSchema.name}</strong> is
                configured against{" "}
                <strong className="font-mono">
                  {sourceCatalog}.{sourceSchema}
                </strong>
                . Send a message to start exploring your data.
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  setInput(
                    "Explore the source data and analyze how well it maps to my target schema. Start with listing all available tables and their metadata."
                  );
                  setTimeout(() => inputRef.current?.focus(), 100);
                }}
              >
                Start automatic exploration
              </Button>
            </div>
          )}

          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} />
          ))}

          {isStreaming && (
            <div className="flex items-center gap-2 text-muted-foreground text-sm pl-4">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>AI is thinking...</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="border-t p-4">
        <div className="max-w-3xl mx-auto flex gap-3">
          <Textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              configured
                ? "Ask the AI to explore, analyze, or generate pipelines..."
                : "Configure your target schema and source first..."
            }
            disabled={!configured}
            rows={1}
            className="flex-1 resize-none min-h-[44px]"
          />
          <Button
            onClick={sendMessage}
            disabled={!input.trim() || isStreaming || !configured}
            size="icon"
            className="h-[44px] w-[44px]"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
