import { memo } from "react";
import ReactMarkdown from "react-markdown";
import type { ChatMessage } from "@/lib/types";
import { BigPicture } from "@/components/BigPicture";
import { PictureAttachment } from "@/components/PictureAttachment";
import { BranchButton, type Branching } from "@/components/BranchButton";
import { PaintedWith } from "@/components/PaintedWith";
import { ReadAloud } from "@/components/ReadAloud";
import { Button } from "@/components/ui/button";
import { splitStatus } from "@/lib/status";

export interface Illustration {
  image?: string;
  /** Painted by the second model, after the first declined. */
  second?: boolean;
  /** Which milder version it is (1 to 4), when both models declined the scene as written. */
  milder?: number;
  /** Whose portraits the painter was given. */
  faces?: string[];
  loading: boolean;
  error?: string;
}

const MessageItem = memo(function MessageItem({
  message,
  illustration,
  onIllustrate,
  branching,
}: {
  message: ChatMessage;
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
  return (
    <article className="prose-chronicle">
      <ReactMarkdown>{splitStatus(message.content).story}</ReactMarkdown>

      {illustration?.image && (
        <BigPicture
          src={illustration.image}
          alt="Illustration of the current scene"
          className="mt-4 block w-full max-w-3xl rounded border border-gold/30"
        />
      )}
      {illustration?.image && <PaintedWith names={illustration.faces} />}
      {illustration?.image && !!illustration.milder && (
        <p className="mt-2 text-xs text-muted-foreground">
          The image models declined this scene as it is written, so this is a milder version of it
          (step {illustration.milder} of 4).
        </p>
      )}
      {illustration?.second && (
        <p className="mt-2 text-xs text-muted-foreground">
          The first image model could not paint this scene, so a second one did. That costs about as much as four turns.
        </p>
      )}

      {illustration?.error && (
        <p className="mt-2 text-sm text-destructive">{illustration.error}</p>
      )}

      <div className="mt-3 flex flex-wrap items-start gap-2">
        <ReadAloud id={message.id} text={message.content} speakers={message.speakers} />
      {onIllustrate && (
        <Button
          type="button"
          onClick={() => onIllustrate(message)}
          disabled={illustration?.loading}
          title="A lifelike picture with the faces you gave people. Costs about as much as two or three turns"
          variant="outline"
          className="rounded border border-gold/40 px-3.5 text-[13px] text-gold transition-colors hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-50"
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
  return (
    <>
      {visible.map((m) => (
        <MessageItem
          key={m.id}
          message={m}
          illustration={illustrations?.[m.id]}
          onIllustrate={m.role === "assistant" ? onIllustrate : undefined}
          branching={branching}
        />
      ))}
    </>
  );
});
