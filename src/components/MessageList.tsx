import { memo } from "react";
import ReactMarkdown from "react-markdown";
import type { ChatMessage } from "@/lib/types";
import { PictureAttachment } from "@/components/PictureAttachment";
import { ReadAloud } from "@/components/ReadAloud";
import { Button } from "@/components/ui/button";

const LEDGER_LABELS = ["Location", "Time", "Funds", "Stress", "Inventory", "Reputation"];

export interface Illustration {
  url?: string;
  final: boolean;
  loading: boolean;
  error?: string;
}

/** Remove the trailing status ledger from older messages so only the latest one shows it. */
function stripLedger(content: string): string {
  const idx = content.search(/\n-{3,}\s*\n(?=[\s\S]*\*\*(Location|Funds|Time)\*\*)/);
  return idx === -1 ? content : content.slice(0, idx).trimEnd();
}

/** Force each ledger entry onto its own line, even if the model ran them together. */
function formatLedger(content: string): string {
  const idx = content.search(/\n-{3,}\s*\n(?=[\s\S]*\*\*(Location|Funds|Time)\*\*)/);
  if (idx === -1) return content;
  const head = content.slice(0, idx).trimEnd();
  let tail = content.slice(idx).replace(/^\n-{3,}\s*\n/, "");
  for (const label of LEDGER_LABELS) {
    tail = tail.replace(new RegExp(`\\s*(?:\\*\\*)?${label}(?:\\*\\*)?\\s*:`, "g"), `\n- **${label}**:`);
  }
  const lines = tail
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return `${head}\n\n---\n\n${lines.join("\n")}\n`;
}

const MessageItem = memo(function MessageItem({
  message,
  isLatestAssistant,
  illustration,
  onIllustrate,
}: {
  message: ChatMessage;
  isLatestAssistant: boolean;
  illustration?: Illustration;
  onIllustrate?: (message: ChatMessage) => void;
}) {
  if (message.role !== "assistant") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded border border-gold/30 bg-secondary/60 px-4 py-2.5 font-serif text-base italic text-foreground/90">
          {message.content}
          {message.pictures?.map((picture) => <PictureAttachment key={picture.path} picture={picture} />)}
        </div>
      </div>
    );
  }
  return (
    <article className="prose-chronicle">
      <ReactMarkdown>
        {isLatestAssistant ? formatLedger(message.content) : stripLedger(message.content)}
      </ReactMarkdown>

      {illustration?.url && (
        <figure className="mt-4 overflow-hidden rounded border border-gold/30">
          <img
            src={illustration.url}
            alt="Illustration of the current scene"
            className={
              illustration.final
                ? "block w-full transition-[filter] duration-500"
                : "block w-full blur-2xl transition-[filter] duration-500"
            }
          />
        </figure>
      )}

      {illustration?.error && (
        <p className="mt-2 text-sm text-destructive">{illustration.error}</p>
      )}

      <div className="mt-3 flex flex-wrap items-start gap-2">
        <ReadAloud text={isLatestAssistant ? formatLedger(message.content) : stripLedger(message.content)} />
      {onIllustrate && (
        <Button
          type="button"
          onClick={() => onIllustrate(message)}
          disabled={illustration?.loading}
          variant="outline"
          className="rounded border border-gold/40 px-3 py-1.5 font-serif text-xs uppercase tracking-[0.2em] text-gold transition-colors hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {illustration?.loading
            ? "Painting the scene…"
            : illustration?.url
              ? "Paint again"
              : "Illustrate this scene"}
        </Button>
      )}
      </div>
    </article>
  );
});

export const MessageList = memo(function MessageList({
  messages,
  illustrations,
  onIllustrate,
}: {
  messages: ChatMessage[];
  illustrations?: Record<string, Illustration>;
  onIllustrate?: (message: ChatMessage) => void;
}) {
  const visible = messages.filter((m) => !/FORCE_RELOAD|<!doctype html|<html/i.test(m.content));
  const lastAssistantId = [...visible].reverse().find((m) => m.role === "assistant")?.id;
  return (
    <>
      {visible.map((m) => (
        <MessageItem
          key={m.id}
          message={m}
          isLatestAssistant={m.id === lastAssistantId}
          illustration={illustrations?.[m.id]}
          onIllustrate={m.role === "assistant" ? onIllustrate : undefined}
        />
      ))}
    </>
  );
});
