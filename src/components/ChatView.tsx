import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { playTurn, compressAndUpdate } from "@/lib/chronicle.functions";
import { storage } from "@/lib/storage";
import { MessageList, type Illustration } from "@/components/MessageList";
import { ActionComposer } from "@/components/ActionComposer";
import { streamImage } from "@/lib/streamImage";
import type { Campaign, ChatMessage, Picture } from "@/lib/types";
import { PictureAttachment } from "@/components/PictureAttachment";
import { appendPendingAction } from "@/lib/turn";

const KEEP_RECENT = 12; // verbatim recent messages sent to AI
const COMPRESS_TRIGGER = 20; // when uncompressed messages exceed this, compress

interface Props {
  campaign: Campaign;
  onUpdate: (c: Campaign) => void;
}

export function ChatView({ campaign, onUpdate }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [illustrations, setIllustrations] = useState<Record<string, Illustration>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  const runTurn = useServerFn(playTurn);
  const runCompress = useServerFn(compressAndUpdate);

  // Keep the latest campaign in a ref so `send` stays referentially stable.
  const campaignRef = useRef(campaign);
  campaignRef.current = campaign;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [campaign.messages.length, loading]);

  const send = useCallback(
    async (userText: string, isOpener = false, pictures: Picture[] = []) => {
      setError(null);
      setLoading(true);

      const base = campaignRef.current;
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: userText,
        ts: Date.now(),
        pictures,
      };

      let working: Campaign = isOpener
        ? base
        : { ...base, messages: appendPendingAction(base.messages, userMsg) };

      if (!isOpener) {
        storage.save(working);
        onUpdate(working);
      }

      try {
        const tail = working.messages.slice(
          Math.max(working.summarizedThrough + 1, working.messages.length - KEEP_RECENT),
        );
        const recent = isOpener
          ? []
          : tail.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));

        const { narration } = await runTurn({
          data: {
            setup: working.setup,
            summary: working.summary,
            world: working.world,
            recentMessages: recent,
             userMessage: userText || "I add a picture to my chronicle.",
          },
        });

        const aiMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: narration,
          ts: Date.now(),
        };

        working = { ...working, messages: [...working.messages, aiMsg] };
        storage.save(working);
        onUpdate(working);

        const uncompressedCount = working.messages.length - (working.summarizedThrough + 1);
        if (uncompressedCount > COMPRESS_TRIGGER) {
          const compressUpTo = working.messages.length - KEEP_RECENT;
          const slice = working.messages.slice(working.summarizedThrough + 1, compressUpTo);
          if (slice.length > 0) {
            try {
              const { world, summary } = await runCompress({
                data: {
                  setup: working.setup,
                  previousSummary: working.summary,
                  world: working.world,
                  messagesToCompress: slice.map((m) => ({ role: m.role, content: m.content })),
                },
              });
              working = { ...working, world, summary, summarizedThrough: compressUpTo - 1 };
              storage.save(working);
              onUpdate(working);
            } catch (e) {
              console.error("compression failed (non-fatal):", e);
            }
          }
        } else if (working.messages.length % 4 === 0) {
          try {
            const slice = working.messages.slice(working.summarizedThrough + 1);
            const { world, summary } = await runCompress({
              data: {
                setup: working.setup,
                previousSummary: working.summary,
                world: working.world,
                messagesToCompress: slice.map((m) => ({ role: m.role, content: m.content })),
              },
            });
            working = { ...working, world, summary };
            storage.save(working);
            onUpdate(working);
          } catch {
            /* ignore */
          }
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Something went wrong.";
        if (msg.includes("RATE_LIMIT"))
          setError("You're sending turns too quickly. Wait a moment and try again.");
        else if (msg.includes("PAYMENT_REQUIRED"))
          setError("AI credits exhausted. Add credits in Settings → Workspace → Usage.");
        else if (msg.includes("CONTENT_FILTER"))
          setError(
            "The Chronicler couldn't continue that action because the AI's safety filter stopped it. Rephrase the action or take the scene in a different direction.",
          );
        else if (msg.includes("EMPTY_RESPONSE"))
          setError(
            "The Chronicler returned an empty response. Your action is still here; send it again.",
          );
        else if (msg.includes("CHRONICLER_UNAVAILABLE"))
          setError(
            "The Chronicler couldn't answer just now. Your action is still here; try sending it again.",
          );
        else if (msg.includes("STALE_BUILD") || msg.includes("Unexpected token"))
          setError(
            "The app was updated in the background, so that turn didn't reach the Chronicler. Reload the page, then send it again — your chronicle is safe.",
          );
        else setError(msg);
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Kick off opening narration when campaign is brand new.
  useEffect(() => {
    if (campaign.messages.length === 0 && !loading) {
      void send(
        "Open the first scene. Put me somewhere concrete with someone to talk to, and end by asking me who I am.",
        true,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSend = useCallback((text: string, pictures: Picture[]) => void send(text, false, pictures), [send]);

  const handleIllustrate = useCallback(async (message: ChatMessage) => {
    setIllustrations((prev) => ({
      ...prev,
      [message.id]: { ...prev[message.id], loading: true, final: false, error: undefined },
    }));
    try {
      await streamImage(
        "/api/generate-scene-image",
        {
          scene: message.content,
        },
        (url, isFinal) => {
          setIllustrations((prev) => ({
            ...prev,
            [message.id]: { url, final: isFinal, loading: !isFinal },
          }));
        },
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not paint that scene.";
      setIllustrations((prev) => ({
        ...prev,
        [message.id]: {
          ...prev[message.id],
          loading: false,
          final: true,
          error: msg.includes("429")
            ? "Too many illustrations too quickly — try again in a moment."
            : msg.includes("402")
              ? "AI credits exhausted. Add credits in Settings → Workspace → Usage."
              : msg,
        },
      }));
    }
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-10">
        <div className="mx-auto max-w-3xl space-y-8">
          {(campaign.setup.pictures?.length ?? 0) > 0 && <div className="flex flex-wrap gap-3">{campaign.setup.pictures?.map((picture) => <PictureAttachment key={picture.path} picture={picture} />)}</div>}
          {campaign.messages.length === 0 && !loading && (
            <div className="text-center font-serif italic text-muted-foreground">
              The ink is wet. The chronicle waits.
            </div>
          )}

          <MessageList
            messages={campaign.messages}
            illustrations={illustrations}
            onIllustrate={handleIllustrate}
          />


          {loading && (
            <div className="divider-ornament text-sm italic">
              <span>the Chronicler writes…</span>
            </div>
          )}
          {error && (
            <div className="rounded border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive-foreground">
              {error}
            </div>
          )}
        </div>
      </div>

      <ActionComposer loading={loading} onSend={handleSend} />
    </div>
  );
}
