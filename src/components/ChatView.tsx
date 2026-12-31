import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useRunTurn } from "@/hooks/use-run-turn";
import { compressAndUpdate, describePicture, fillCharacters, paintScene } from "@/lib/chronicle.functions";
import { COMPRESS_TRIGGER, KEEP_RECENT, nextCardBatch, unsummarizedMessages } from "@/lib/memory";
import { branch, branchTitle, rereadCost } from "@/lib/branches";
import { correctionsSince } from "@/lib/edits";
import { facesOnly } from "@/lib/face-only";
import { facesForPainter, justBefore, sceneForPainter } from "@/lib/illustration";
import { withOocRulings } from "@/lib/ooc";
import { album } from "@/lib/album";
import { newestByMessage, paintingOf, withPainting } from "@/lib/paintings";
import { lastActionIndex, undoLastAction, withCheckpoint, withoutLastReply } from "@/lib/undo";
import { contentForAI, earlierPictureNotes, picturesToDescribe } from "@/lib/picture-notes";
import { pictureForAI } from "@/lib/pictures";
import { openingAction, withDescriptions } from "@/lib/new-campaign";
import { begin } from "@/lib/ready-made";
import { readReply, withSpeakers } from "@/lib/speakers";
import { presentNow, withWitnesses } from "@/lib/witnesses";
import { storage } from "@/lib/storage";
import { offeredPictures, ownPictures, readPicture, withoutShown } from "@/lib/picture-box";
import { keptPace, weight, type ScenePace } from "@/lib/scene-pace";
import { splitSuggestions } from "@/lib/suggestions";
import { ledgerToSend } from "@/lib/status";
import { narrator } from "@/lib/narrator";
import { noticeReady } from "@/lib/ready-notice";
import { MessageList } from "@/components/MessageList";
import type { Illustration } from "@/components/ScenePicture";
import type { Branching } from "@/components/BranchButton";
import { FilmMode } from "@/components/FilmMode";
import { SceneStrip } from "@/components/SceneStrip";
import { StatusList } from "@/components/StatusList";
import { TurnActions } from "@/components/TurnActions";
import { ActionComposer, type RestoredAction } from "@/components/ActionComposer";
import { Button } from "@/components/ui/button";
import { pictureKey, type Campaign, type ChatMessage, type Picture } from "@/lib/types";
import { PictureAttachment } from "@/components/PictureAttachment";

interface Props {
  campaign: Campaign;
  onUpdate: (c: Campaign) => void;
  /** Change something beside the story, starting from the newest saved version. */
  onChange: (change: (c: Campaign) => Campaign) => void;
  /** True while the Chronicler is writing for this campaign, even if the player left and came back. */
  busy: boolean;
  onBusy: (busy: boolean) => void;
  /** Open a "what if" path that was just made. */
  onBranch: (c: Campaign) => void;
  /** Words from the panel to put in the text box. */
  offered: string | null;
  onOfferTaken: () => void;
  /** Show the story full screen. */
  film: boolean;
  /** The player left the full screen, perhaps with words that were not sent yet. */
  onFilmEnd: (typed: string) => void;
}

/** The server accepts this many pictures per action; any others arrive as descriptions. */
const MAX_IMAGES = 6;
const PICTURE_MISSED =
  "The Chronicler could not fully read your picture, so it may be missing from this reply or from later ones. It will be tried again on your next action.";

export function ChatView({ campaign, onUpdate, onChange, busy: loading, onBusy, onBranch, offered, onOfferTaken, film, onFilmEnd }: Props) {
  const [fillingCards, setFillingCards] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState<RestoredAction | null>(null);
  const [illustrations, setIllustrations] = useState<Record<string, Illustration>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const openerSent = useRef(false); // effects run twice in development, which would pay for two openings

  const runTurn = useRunTurn();
  const runCompress = useServerFn(compressAndUpdate);
  const runDescribe = useServerFn(describePicture);
  const runPaint = useServerFn(paintScene);
  const runFill = useServerFn(fillCharacters);

  /** Save what the turn changed so far, and show it. */
  const persist = (turn: Campaign): Campaign => {
    const saved = storage.saveTurn(turn);
    onUpdate(saved);
    return saved;
  };

  // Keep the latest campaign in a ref so `send` stays referentially stable.
  const campaignRef = useRef(campaign);
  campaignRef.current = campaign;

  // A new reply is shown from its first line. While waiting for one, the newest action stays in view.
  const lastIsReply = campaign.messages.at(-1)?.role === "assistant";
  useEffect(() => {
    const view = scrollRef.current;
    if (!view) return;
    const reply = lastIsReply && !loading ? [...view.querySelectorAll("article")].at(-1) : undefined;
    const top = reply
      ? view.scrollTop + reply.getBoundingClientRect().top - view.getBoundingClientRect().top - 16
      : view.scrollHeight;
    view.scrollTo({ top, behavior: "smooth" });
  }, [campaign.messages.length, loading, lastIsReply]);

  /**
   * Show the AI the new pictures, and put every picture it has not described
   * yet into words. A picture that fails is skipped and tried again next turn.
   */
  async function lookAtPictures(c: Campaign, fresh: Picture[]) {
    const seen: { picture: Picture; image: string }[] = [];
    const described = new Map<string, string>();
    let missed = false;
    const all = [...(c.setup.pictures ?? []), ...c.messages.flatMap((m) => m.pictures ?? [])];
    await Promise.all(
      picturesToDescribe(all, fresh).map(async (picture) => {
        const isFresh = fresh.includes(picture);
        try {
          const image = await pictureForAI(picture);
          if (isFresh) seen.push({ picture, image });
          const { description } = await runDescribe({ data: { image } });
          described.set(pictureKey(picture), description);
        } catch (e) {
          console.error("picture could not be read (will retry next turn):", e);
          if (isFresh) missed = true;
        }
      }),
    );
    // In the order the player added them, because the opening names them in that order.
    const sent = seen.sort((a, b) => fresh.indexOf(a.picture) - fresh.indexOf(b.picture)).slice(0, MAX_IMAGES);
    return {
      campaign: withDescriptions(c, described),
      images: sent.map((s) => s.image),
      shown: sent.map((s) => s.picture),
      missed,
    };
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
          messages: batch.messages.map((m) => ({ role: m.role, content: withWitnesses(contentForAI(m), m) })),
        },
      });
      next = persist({ ...next, world: { ...next.world, ...people }, charactersThrough: batch.through });
    }
    setFillingCards(false);
    return next;
  }

  /**
   * Have the Chronicler answer the newest action, or open the story when there
   * is none. When a new reply fails, `previous` brings the old one back.
   */
  const reply = async (start: Campaign, previous?: Campaign) => {
    setError(null);
    onBusy(true);
    let working = start;
    let answered = false;

    try {
      const isOpener = working.messages.length === 0;
      // The opening has a whole world to set up, so it is always told at the normal pace.
      const scenePace: ScenePace = isOpener ? "normal" : (working.scenePace ?? "normal");
      // The opening scene looks at the pictures chosen during setup.
      const fresh = (isOpener ? working.setup.pictures : working.messages.at(-1)?.pictures) ?? [];
      const seen = await lookAtPictures(working, fresh);
      if (seen.campaign !== working) {
        working = seen.campaign;
        if (!previous) working = persist(working);
      }

      const tail = unsummarizedMessages(working);
      const firstSent = working.messages.length - tail.length;

      const offers = offeredPictures(working);
      const { narration } = await runTurn({
        data: {
          setup: working.setup,
          summary: working.summary,
          world: working.world,
          recentMessages: tail.slice(0, -1).map((m) => ({ role: m.role, content: withWitnesses(withSpeakers(splitSuggestions(contentForAI(m)).story, m), m) })),
          present: presentNow(working.messages),
          scenePace,
          ledger: ledgerToSend(working.messages, firstSent),
          userMessage: isOpener ? openingAction(working, begin, seen.shown) : contentForAI(tail[tail.length - 1]),
          images: seen.images,
          boxNotes: offers.map((p) => p.note),
          pictureNotes: earlierPictureNotes(working.messages, firstSent, working.setup.pictures),
          rulings: (working.rulings ?? []).map((r) => r.text),
          corrections: correctionsSince(working, firstSent),
        },
      });

      const { content: told, shown } = readPicture(narration, offers, working.messages.at(-1)?.content);
      const aiMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        ...readReply(told),
        ...(shown && { shown }),
        ...keptPace(scenePace),
        ts: Date.now(),
      };

      working = persist({ ...working, messages: [...working.messages, aiMsg] });
      answered = true;
      if (mountedRef.current) narrator.autoRead(aiMsg.id, aiMsg.content, aiMsg.speakers);
      noticeReady(working.title);
      if (seen.missed) setError(PICTURE_MISSED);

      if (weight(unsummarizedMessages(working)) > COMPRESS_TRIGGER) {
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
                  content: withWitnesses(splitSuggestions(contentForAI(m)).story, m),
                })),
                rulings: (working.rulings ?? []).map((r) => r.text),
                corrections: correctionsSince(working, working.summarizedThrough + 1),
              },
            });
            working = persist({
              ...withCheckpoint(working),
              world,
              summary,
              summarizedThrough: compressUpTo - 1,
              charactersThrough: compressUpTo - 1,
            });
          } catch (e) {
            console.error("compression failed (non-fatal):", e);
          }
        }
      }
    } catch (e) {
      if (previous && !answered) persist(previous);
      if (!answered) noticeReady(working.title, true);
      const msg = e instanceof Error ? e.message : "Something went wrong.";
      if (msg.includes("RATE_LIMIT"))
        setError("You're sending turns too quickly. Wait a moment and try again.");
      else if (msg.includes("PAYMENT_REQUIRED"))
        setError("AI credits exhausted. Add credits in Settings → Workspace → Usage.");
      else if (msg.includes("STALE_BUILD") || msg.includes("Unexpected token") || msg.includes("JSON"))
        setError(
          "The app was updated in the background, so that turn didn't reach the Chronicler. Reload the page, then press Send again. Your chronicle is safe.",
        );
      else setError(msg);
    } finally {
      setFillingCards(false);
      onBusy(false);
    }
  };

  const send = useCallback(
    async (text: string, pictures: Picture[] = []) => {
      const message: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
        ts: Date.now(),
        pictures,
      };
      const next = storage.update(campaignRef.current.id, (c) =>
        withOocRulings({ ...c, messages: [...c.messages, { ...message, ...keptPace(c.scenePace) }] }, message),
      );
      if (!next) return;
      onUpdate(next);
      await reply(next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** Answer the newest action again. The old reply stays saved until a new one arrives. */
  const retry = () => {
    const now = storage.get(campaign.id);
    const base = now && withoutLastReply(now);
    if (!base) return;
    narrator.stop();
    onUpdate(base);
    void reply(base, base === now ? undefined : now);
  };

  /** Take the newest action back, and return its words to the text box. */
  const undo = () => {
    const now = storage.get(campaign.id);
    const before = now && undoLastAction(now);
    if (!before) return;
    const { id, content, pictures } = now.messages[lastActionIndex(now)];
    narrator.stop();
    setError(null);
    onUpdate(storage.save(before));
    setRestored({ id, text: content, pictures: pictures ?? [] });
  };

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
    if (campaign.messages.length === 0 && !loading && !openerSent.current) {
      openerSent.current = true;
      void reply(campaign);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSend = useCallback((text: string, pictures: Picture[]) => void send(text, pictures), [send]);

  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const setPace = useCallback((scenePace: ScenePace) => changeRef.current((c) => ({ ...c, scenePace })), []);

  const handleIllustrate = useCallback(async (message: ChatMessage) => {
    const show = (illustration: Illustration) =>
      setIllustrations((all) => ({ ...all, [message.id]: { ...all[message.id], ...illustration } }));
    show({ loading: true, error: undefined });
    try {
      const faces = await facesOnly(facesForPainter(campaignRef.current, message));
      const scene = sceneForPainter(
        campaignRef.current,
        message.content,
        faces,
        justBefore(campaignRef.current.messages, message.id),
      );
      const { image, ...made } = await runPaint({ data: { scene, faces } });
      const about = { ...made, faces: faces.map((f) => f.name) };
      try {
        const painting = paintingOf(campaignRef.current, message.id, about);
        await album.keep(painting.id, image);
        onChange((c) => withPainting(c, painting));
        show({ loading: false, unkept: undefined });
      } catch (e) {
        console.error("the picture could not be kept:", e);
        show({ loading: false, unkept: { image, ...about } });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      show({
        loading: false,
        error: msg.includes("RATE_LIMIT")
          ? "Too many illustrations too quickly. Try again in a moment."
          : msg.includes("PAYMENT_REQUIRED")
            ? "AI credits exhausted. Add credits in Settings → Workspace → Usage."
            : msg || "The scene could not be painted.",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const own = useMemo(
    () => ownPictures({ box: campaign.box, messages: campaign.messages, setup: campaign.setup }),
    [campaign.box, campaign.messages, campaign.setup],
  );
  const painted = useMemo(() => newestByMessage(campaign.paintings), [campaign.paintings]);

  /** Take a picture from the box out of a reply. Not while the Chronicler writes, which would bring it back. */
  const hidePicture = useCallback((id: string) => changeRef.current((c) => withoutShown(c, id)), []);

  const openBranch = useRef(onBranch);
  openBranch.current = onBranch;
  const branching = useMemo<Branching>(
    () => ({
      preview: (id) => {
        const now = campaignRef.current;
        const length = now.messages.findIndex((m) => m.id === id) + 1;
        return { title: branchTitle(now, storage.list()), extraTurns: rereadCost(now, length) };
      },
      create: (id, title) => {
        const next = branch(storage.get(campaignRef.current.id) ?? campaignRef.current, id, title);
        if (next) openBranch.current(storage.save(next));
      },
    }),
    [],
  );

  useEffect(() => {
    if (!offered) return;
    setRestored({ id: crypto.randomUUID(), text: offered, pictures: [] });
    onOfferTaken();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offered]);

  // Only the newest reply offers suggestions, and only until the player answers it.
  const latest = campaign.messages.at(-1);
  const latestReply = latest?.role === "assistant" ? latest.content : "";
  const suggestions = useMemo(() => splitSuggestions(latestReply).suggestions, [latestReply]);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      {film && (
        <FilmMode
          campaign={campaign}
          loading={loading}
          error={error}
          unkept={latest && illustrations[latest.id]?.unkept?.image}
          onSend={(text) => void send(text)}
          onClose={onFilmEnd}
        />
      )}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-10">
        <div className="space-y-8">
          {(campaign.setup.pictures?.length ?? 0) > 0 && <div className="flex flex-wrap gap-3">{campaign.setup.pictures?.map((picture) => <PictureAttachment key={picture.path} compact picture={picture} />)}</div>}
          {campaign.messages.length === 0 && !loading && (
            <div className="text-center font-serif italic text-muted-foreground">
              The ink is wet. The chronicle waits.
            </div>
          )}

          <MessageList
            messages={campaign.messages}
            illustrations={illustrations}
            painted={painted}
            onIllustrate={handleIllustrate}
            own={own}
            onHidePicture={loading ? undefined : hidePicture}
            branching={branching}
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
          <StatusList
            messages={campaign.messages}
            className="rounded border border-border p-4 lg:hidden"
          />
          {!loading && <SceneStrip campaign={campaign} onChange={onChange} />}
          {!loading && <TurnActions campaign={campaign} onUndo={undo} onRetry={retry} />}
          {!loading && campaign.messages.length === 0 && error && (
            <Button type="button" variant="outline" onClick={retry}>
              Try again
            </Button>
          )}
        </div>
      </div>

      <ActionComposer restored={restored} loading={loading} suggestions={suggestions} pace={campaign.scenePace} onPace={setPace} onSend={handleSend} />
    </div>
  );
}
