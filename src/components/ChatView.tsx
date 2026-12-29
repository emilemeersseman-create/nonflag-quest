import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { playTurn, compressAndUpdate, describePicture, fillCharacters } from "@/lib/chronicle.functions";
import { COMPRESS_TRIGGER, KEEP_RECENT, nextCardBatch, unsummarizedMessages } from "@/lib/memory";
import { contentForAI, earlierPictureNotes, picturesToDescribe } from "@/lib/picture-notes";
import { pictureForAI } from "@/lib/pictures";
import { storage } from "@/lib/storage";
import { splitSuggestions } from "@/lib/suggestions";
import { narrator } from "@/lib/narrator";
import { MessageList, type Illustration } from "@/components/MessageList";
import { ActionComposer } from "@/components/ActionComposer";
import { streamImage } from "@/lib/streamImage";
import type { Campaign, ChatMessage, Picture } from "@/lib/types";
import { PictureAttachment } from "@/components/PictureAttachment";

interface Props {
  campaign: Campaign;
  onUpdate: (c: Campaign) => void;
}

/** The server accepts this many pictures per action; any others arrive as descriptions. */
const MAX_IMAGES = 6;
const PICTURE_MISSED =
  "The Chronicler could not fully read your picture, so it may be missing from this reply or from later ones. It will be tried again on your next action.";

function withDescriptions(c: Campaign, described: Map<string, string>): Campaign {
  if (described.size === 0) return c;
  const update = (p: Picture): Picture =>
    described.has(p.path) ? { ...p, description: described.get(p.path) } : p;
  return {
    ...c,
    setup: { ...c.setup, pictures: c.setup.pictures?.map(update) },
    messages: c.messages.map((m) => (m.pictures?.length ? { ...m, pictures: m.pictures.map(update) } : m)),
  };
}

export function ChatView({ campaign, onUpdate }: Props) {
  const [loading, setLoading] = useState(false);
  const [fillingCards, setFillingCards] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [illustrations, setIllustrations] = useState<Record<string, Illustration>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  const runTurn = useServerFn(playTurn);
  const runCompress = useServerFn(compressAndUpdate);
  const runDescribe = useServerFn(describePicture);
  const runFill = useServerFn(fillCharacters);

  // Keep the latest campaign in a ref so `send` stays referentially stable.
  const campaignRef = useRef(campaign);
  campaignRef.current = campaign;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [campaign.messages.length, loading]);

  /**
   * Show the AI the new pictures, and put every picture it has not described
   * yet into words. A picture that fails is skipped and tried again next turn.
   */
  async function lookAtPictures(c: Campaign, fresh: Picture[]) {
    const images: string[] = [];
    const described = new Map<string, string>();
    let missed = false;
    const all = [...(c.setup.pictures ?? []), ...c.messages.flatMap((m) => m.pictures ?? [])];
    await Promise.all(
      picturesToDescribe(all, fresh).map(async (picture) => {
        const isFresh = fresh.includes(picture);
        try {
          const image = await pictureForAI(picture);
          if (isFresh) images.push(image);
          const { description } = await runDescribe({ data: { image } });
          described.set(picture.path, description);
        } catch (e) {
          console.error("picture could not be read (will retry next turn):", e);
          if (isFresh) missed = true;
        }
      }),
    );
    return { campaign: withDescriptions(c, described), images: images.slice(0, MAX_IMAGES), missed };
  }

  /** Give a campaign from before character cards its cards, once, from its saved messages. */
  async function fillOlderCards(c: Campaign): Promise<Campaign> {
    let next = c;
    for (let batch = nextCardBatch(next); batch; batch = nextCardBatch(next)) {
      setFillingCards(true);
      const people = await runFill({
        data: {
          setup: next.setup,
          characters: next.world.characters,
          relationships: next.world.relationships,
          messages: batch.messages.map((m) => ({ role: m.role, content: contentForAI(m) })),
        },
      });
      next = { ...next, world: { ...next.world, ...people }, charactersThrough: batch.through };
      storage.save(next);
      onUpdate(next);
    }
    setFillingCards(false);
    return next;
  }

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

      let working: Campaign = isOpener ? base : { ...base, messages: [...base.messages, userMsg] };

      if (!isOpener) {
        storage.save(working);
        onUpdate(working);
      }

      try {
        // The opening scene looks at the pictures chosen during setup.
        const fresh = isOpener ? (working.setup.pictures ?? []) : pictures;
        const seen = await lookAtPictures(working, fresh);
        if (seen.campaign !== working) {
          working = seen.campaign;
          storage.save(working);
          onUpdate(working);
        }

        const tail = unsummarizedMessages(working);
        const recent = isOpener
          ? []
          : tail.slice(0, -1).map((m) => ({ role: m.role, content: contentForAI(m) }));

        const { narration } = await runTurn({
          data: {
            setup: working.setup,
            summary: working.summary,
            world: working.world,
            recentMessages: recent,
            userMessage: isOpener ? userText : contentForAI(tail[tail.length - 1]),
            images: seen.images,
            pictureNotes: earlierPictureNotes(
              working.messages,
              working.messages.length - tail.length,
              working.setup.pictures,
            ),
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
        if (mountedRef.current) narrator.autoRead(aiMsg.id, aiMsg.content);
        if (seen.missed) setError(PICTURE_MISSED);

        const uncompressedCount = working.messages.length - (working.summarizedThrough + 1);
        if (uncompressedCount > COMPRESS_TRIGGER) {
          const compressUpTo = working.messages.length - KEEP_RECENT;
          const slice = working.messages.slice(working.summarizedThrough + 1, compressUpTo);
          if (slice.length > 0) {
            try {
              working = await fillOlderCards(working);
              const { world, summary } = await runCompress({
                data: {
                  setup: working.setup,
                  previousSummary: working.summary,
                  world: working.world,
                  // Suggestions never happened, so they stay out of the record.
                  messagesToCompress: slice.map((m) => ({
                    role: m.role,
                    content: splitSuggestions(contentForAI(m)).story,
                  })),
                },
              });
              working = {
                ...working,
                world,
                summary,
                summarizedThrough: compressUpTo - 1,
                charactersThrough: compressUpTo - 1,
              };
              storage.save(working);
              onUpdate(working);
            } catch (e) {
              console.error("compression failed (non-fatal):", e);
            }
          }
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Something went wrong.";
        if (msg.includes("RATE_LIMIT"))
          setError("You're sending turns too quickly. Wait a moment and try again.");
        else if (msg.includes("PAYMENT_REQUIRED"))
          setError("AI credits exhausted. Add credits in Settings → Workspace → Usage.");
        else if (msg.includes("STALE_BUILD") || msg.includes("Unexpected token") || msg.includes("JSON"))
          setError(
            "The app was updated in the background, so that turn didn't reach the Chronicler. Reload the page, then send it again — your chronicle is safe.",
          );
        else setError(msg);
      } finally {
        setLoading(false);
        setFillingCards(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Leaving a chronicle silences it, and stops a late reply from being read.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      narrator.stop();
    };
  }, []);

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
          scene: splitSuggestions(message.content).story,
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

  // Only the newest reply offers suggestions, and only until the player answers it.
  const latest = campaign.messages.at(-1);
  const latestReply = latest?.role === "assistant" ? latest.content : "";
  const suggestions = useMemo(() => splitSuggestions(latestReply).suggestions, [latestReply]);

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
              <span>{fillingCards ? "writing cards for the people you met earlier, this happens once…" : "the Chronicler writes…"}</span>
            </div>
          )}
          {error && (
            <div className="rounded border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive-foreground">
              {error}
            </div>
          )}
        </div>
      </div>

      <ActionComposer loading={loading} suggestions={suggestions} onSend={handleSend} />
    </div>
  );
}
