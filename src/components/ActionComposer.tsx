import { memo, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PictureUpload, type PictureUploadHandle } from "@/components/PictureUpload";
import { pastedPictures } from "@/lib/pasted";
import { PictureAttachment } from "@/components/PictureAttachment";
import { SuggestedActions } from "@/components/SuggestedActions";
import { withSuggestion } from "@/lib/suggestions";
import type { Picture } from "@/lib/types";

/** An action the player took back, to change or send again. */
export interface RestoredAction {
  id: string;
  text: string;
  pictures: Picture[];
}

interface Props {
  restored: RestoredAction | null;
  loading: boolean;
  suggestions: string[];
  onSend: (text: string, pictures: Picture[]) => void;
}

/**
 * Keeps the textarea's value in its own local state so typing never re-renders
 * the (potentially very long) chronicle transcript.
 */
export const ActionComposer = memo(function ActionComposer({ restored, loading, suggestions, onSend }: Props) {
  const [input, setInput] = useState("");
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [uploading, setUploading] = useState(false);

  const textRef = useRef<HTMLTextAreaElement>(null);
  const uploadRef = useRef<PictureUploadHandle>(null);

  useEffect(() => {
    if (!restored) return;
    setInput((typed) => [restored.text, typed.trim()].filter(Boolean).join("\n"));
    setPictures((added) => [...restored.pictures, ...added]);
    textRef.current?.focus();
  }, [restored]);

  const pick = (text: string) => {
    setInput((current) => withSuggestion(current, text, suggestions));
    textRef.current?.focus();
  };

  const submit = () => {
    const text = input.trim();
    if ((!text && pictures.length === 0) || loading || uploading) return;
    setInput("");
    setPictures([]);
    onSend(text, pictures);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="border-t border-border bg-card/60 p-4"
    >
      <SuggestedActions suggestions={suggestions} disabled={loading} onPick={pick} />
      <div className="mx-auto mb-2 flex max-h-32 max-w-3xl gap-2 overflow-x-auto">
        {pictures.map((picture) => <div key={picture.path} className="shrink-0"><PictureAttachment compact picture={picture} onRemove={() => setPictures((items) => items.filter((item) => item.path !== picture.path))} /></div>)}
      </div>
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        <PictureUpload ref={uploadRef} disabled={loading} onBusyChange={setUploading} onUploaded={(picture) => setPictures((items) => [...items, picture])} />
        <textarea
          ref={textRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={(e) => {
            const files = pastedPictures(e);
            if (files.length) uploadRef.current?.add(files);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Describe your action, or paste a picture…"
          rows={2}
          disabled={loading}
          className="min-w-0 flex-1 resize-none rounded border border-border bg-input px-4 py-3 font-serif text-base text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none disabled:opacity-50"
        />
        <Button
          type="submit"
          disabled={loading || uploading || (!input.trim() && pictures.length === 0)}
          className="rounded bg-gradient-gold px-6 font-serif text-base font-medium tracking-wide text-ink shadow-gold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Act
        </Button>
      </div>
      <div className="mx-auto mt-2 max-w-3xl text-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
        Enter to act · Shift+Enter for a new line · (OOC: ...) to instruct the AI
      </div>
    </form>
  );
});
