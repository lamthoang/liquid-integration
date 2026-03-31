import type { ChatMessage } from "../types";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { User, Bot, Wrench, ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import ReactMarkdown from "react-markdown";

export default function MessageBubble({ message }: { message: ChatMessage }) {
  const [open, setOpen] = useState(false);

  if (message.role === "tool") {
    return (
      <div className="pl-10">
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors py-1 cursor-pointer">
            <Wrench className="w-3 h-3" />
            <span className="font-mono">{message.toolName}</span>
            {message.toolResult ? (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 border-green-700 text-green-400"
              >
                done
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 border-yellow-700 text-yellow-400"
              >
                running
              </Badge>
            )}
            {open ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mt-1 rounded-lg border bg-card p-3 text-xs font-mono overflow-x-auto max-h-60 overflow-y-auto">
              {message.toolArgs && (
                <div className="mb-2">
                  <span className="text-muted-foreground">args: </span>
                  <pre className="whitespace-pre-wrap">
                    {JSON.stringify(message.toolArgs, null, 2)}
                  </pre>
                </div>
              )}
              {message.toolResult && (
                <div>
                  <span className="text-muted-foreground">result: </span>
                  <pre className="whitespace-pre-wrap">
                    {JSON.stringify(message.toolResult, null, 2).slice(0, 2000)}
                    {JSON.stringify(message.toolResult, null, 2).length > 2000
                      ? "\n... (truncated)"
                      : ""}
                  </pre>
                </div>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  }

  const isUser = message.role === "user";

  return (
    <div className={`flex gap-3 ${isUser ? "justify-end" : ""}`}>
      {!isUser && (
        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
          <Bot className="w-4 h-4 text-primary" />
        </div>
      )}
      <div
        className={`max-w-[70%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? "bg-primary text-primary-foreground rounded-br-md"
            : "bg-card border rounded-bl-md"
        }`}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : (
          <div className="prose prose-invert prose-sm max-w-none [&_pre]:bg-muted [&_pre]:rounded-lg [&_pre]:p-3 [&_code]:text-xs">
            <ReactMarkdown>{message.content}</ReactMarkdown>
          </div>
        )}
      </div>
      {isUser && (
        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-muted flex items-center justify-center">
          <User className="w-4 h-4 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
