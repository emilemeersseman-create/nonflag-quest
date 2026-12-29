import { memo } from "react";
import ReactMarkdown from "react-markdown";
import type { ChatMessage } from "@/lib/types";
import { PictureAttachment } from "@/components/PictureAttachment";
import { BranchButton, type Branching } from "@/components/BranchButton";
import { ReadAloud } from "@/components/ReadAloud";
import { Button } from "@/components/ui/button";
import { stripLedger } from "@/lib/speech";
import { splitSuggestions } from "@/lib/suggestions";

const LEDGER_LABELS = ["Location", "Time", "Funds", "Stress", "Inventory", "Reputation"];

export interface Illustration {
  image?: string;
  /** Painted by the second model, after the first declined. */
  second?: boolean;
  loading: boolean;
  error?: string;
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
  branching,
}: {
  message: ChatMessage;
  isLatestAssistant: boolean;
  illustration?: Illustration;
  onIllustrate?: (message: ChatMessage) => void;
  branching: Branching;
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
  const { story } = splitSuggestions(message.content);
  return (
    <article className="prose-chronicle">
      <ReactMarkdown>
        {isLatestAssistant ? formatLedger(story) : stripLedger(story)}
      </ReactMarkdown>

      {illustration?.image && (
        <img
          src={illustration.image}
          alt="Illustration of the current scene"
          className="mt-4 block w-full rounded border border-gold/30"
        />
      )}
      {illustration?.second && (
        <p className="mt-2 text-xs text-muted-foreground">
          The first image model declined this scene, so a second one painted it. That costs about as much as four turns.
        </p>
      )}

      {illustration?.error && (
        <p className="mt-2 text-sm text-destructive">{illustration.error}</p>
      )}

      <div className="mt-3 flex flex-wrap items-start gap-2">
        <ReadAloud id={message.id} text={message.content} />
      {onIllustrate && (
        <Button
          type="button"
          onClick={() => onIllustrate(message)}
          disabled={illustration?.loading}
          title="Costs about as much as two turns"
          variant="outline"
          className="rounded border border-gold/40 px-3 py-1.5 font-serif text-xs uppercase tracking-[0.2em] text-gold transition-colors hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {illustration?.loading
            ? "Painting the scene…"
            : illustration?.image
              ? "Paint again"
              : "Illustrate this scene"}
        </Button>
      )}
        <BranchButton id={message.id} branching={branching} />
      </div>
    </article>
  );
});

export const MessageList = memo(function MessageList({
  messages,
  illustrations,
  onIllustrate,
  branching,
}: {
  messages: ChatMessage[];
  illustrations?: Record<string, Illustration>;
  onIllustrate?: (message: ChatMessage) => void;
  branching: Branching;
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
          branching={branching}
        />
      ))}
    </>
  );
});
