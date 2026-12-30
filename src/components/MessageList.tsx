import { memo } from "react";
import ReactMarkdown from "react-markdown";
import type { ChatMessage, Painting } from "@/lib/types";
import { PictureAttachment } from "@/components/PictureAttachment";
import { BranchButton, type Branching } from "@/components/BranchButton";
import { ShownPicture } from "@/components/ShownPicture";
import { ScenePicture, type Illustration } from "@/components/ScenePicture";
import { messageAnchor } from "@/components/WorldBook";
import { ReadAloud } from "@/components/ReadAloud";
import { Button } from "@/components/ui/button";
import { shownIn, type OwnPicture } from "@/lib/picture-box";
import { splitStatus } from "@/lib/status";

const MessageItem = memo(function MessageItem({
  message,
  illustration,
  painting,
  own,
  onHidePicture,
  onIllustrate,
  branching,
}: {
  message: ChatMessage;
  illustration?: Illustration;
  painting?: Painting;
  /** The player's own picture that came with this reply. */
  own?: OwnPicture;
  onHidePicture?: (messageId: string) => void;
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
    <article id={messageAnchor(message.id)} className="prose-chronicle scroll-mt-4">
      <ReactMarkdown>{splitStatus(message.content).story}</ReactMarkdown>

      {own && <ShownPicture picture={own} by={message.shown?.by} onHide={onHidePicture && (() => onHidePicture(message.id))} />}
      <ScenePicture illustration={illustration} painting={painting} />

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
            : illustration?.unkept || painting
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
  painted,
  own,
  onHidePicture,
  onIllustrate,
  branching,
}: {
  messages: ChatMessage[];
  illustrations?: Record<string, Illustration>;
  /** The newest picture of every reply that has one. */
  painted?: Map<string, Painting>;
  /** Every picture of the player's own, by id. */
  own?: Map<string, OwnPicture>;
  onHidePicture?: (messageId: string) => void;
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
          painting={painted?.get(m.id)}
          own={shownIn(m, own)}
          onHidePicture={m.shown ? onHidePicture : undefined}
          onIllustrate={m.role === "assistant" ? onIllustrate : undefined}
          branching={branching}
        />
      ))}
    </>
  );
});
