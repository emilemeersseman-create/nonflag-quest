import { memo, useState } from "react";

interface Props {
  loading: boolean;
  onSend: (text: string) => void;
}

/**
 * Keeps the textarea's value in its own local state so typing never re-renders
 * the (potentially very long) chronicle transcript.
 */
export const ActionComposer = memo(function ActionComposer({ loading, onSend }: Props) {
  const [input, setInput] = useState("");

  const submit = () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    onSend(text);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="border-t border-border bg-card/60 p-4"
    >
      <div className="mx-auto flex max-w-3xl gap-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Describe your action…"
          rows={2}
          disabled={loading}
          className="flex-1 resize-none rounded border border-border bg-input px-4 py-3 font-serif text-base text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="rounded bg-gradient-gold px-6 font-serif text-base font-medium tracking-wide text-ink shadow-gold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Act
        </button>
      </div>
      <div className="mx-auto mt-2 max-w-3xl text-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
        Enter to act · Shift+Enter for a new line
      </div>
    </form>
  );
});
