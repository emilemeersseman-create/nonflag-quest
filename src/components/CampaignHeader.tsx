import { useEffect, useRef, useState } from "react";
import type { Campaign, Pace } from "@/lib/types";
import { PACE_OPTIONS } from "@/lib/types";
import { BackupMenu } from "@/components/BackupMenu";
import { NarratorMenu } from "@/components/NarratorMenu";
import { SoundMenu } from "@/components/SoundMenu";
import { StoryAiMenu } from "@/components/StoryAiMenu";
import { asTree } from "@/lib/branches";
import { album } from "@/lib/album";
import { storage, downloadExport, safeFilename, type ChronicleExport } from "@/lib/storage";

/** A file gets the painted scenes too, one by one because they are large. */
async function withPictures(data: ChronicleExport): Promise<ChronicleExport> {
  const campaigns: Campaign[] = [];
  for (const c of data.campaigns) campaigns.push(await album.pack(c));
  return { ...data, campaigns };
}

interface Props {
  campaign: Campaign;
  allCampaigns: Campaign[];
  onSwitch: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onUpdate: (c: Campaign) => void;
  onImported: () => void;
  panel: Panel;
  onPanel: (panel: Panel) => void;
  /** Open the album, map and relationship web. */
  onBook: () => void;
}

/** What is open beside the story. */
export type Panel = "memory" | "ask" | null;

export function CampaignHeader({
  campaign,
  allCampaigns,
  onSwitch,
  onNew,
  onDelete,
  onUpdate,
  onImported,
  panel,
  onPanel,
  onBook,
}: Props) {
  const [open, setOpen] = useState(false);
  const [paceOpen, setPaceOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const currentPace = PACE_OPTIONS.find((p) => p.id === campaign.setup.pace) ?? PACE_OPTIONS[1];

  const setPace = (pace: Pace) => {
    const next = storage.update(campaign.id, (c) => ({ ...c, setup: { ...c.setup, pace } }));
    if (next) onUpdate(next);
    setPaceOpen(false);
  };

  const exportOne = async () => {
    downloadExport(
      await withPictures(storage.exportData(campaign.id)),
      `${safeFilename(campaign.title)}.chronicle.json`,
    );
    setOpen(false);
    setNotice("Chronicle saved to your downloads.");
  };

  const exportAll = async () => {
    downloadExport(await withPictures(storage.exportData()), `all-chronicles-${safeFilename(new Date().toISOString().slice(0, 10))}.chronicle.json`);
    setOpen(false);
    setNotice(`All ${allCampaigns.length} chronicles saved to your downloads.`);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const found = JSON.parse(await file.text());
      await album.unpack(found?.campaigns ?? found);
      const result = storage.importData(JSON.stringify(found));
      onImported();
      setOpen(false);
      setNotice(
        `Restored — ${result.added} added, ${result.updated} updated${result.skipped ? `, ${result.skipped} already current` : ""}.`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "That file couldn't be read.");
    }
  };


  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-4 py-2.5 sm:px-6">
      <div className="min-w-0 break-words font-serif text-2xl leading-tight text-foreground">{campaign.title}</div>
      <div className="relative flex flex-wrap items-center gap-2">
        {(["memory", "ask"] as const).map((p) => (
          <button
            key={p}
            onClick={() => onPanel(panel === p ? null : p)}
            aria-pressed={panel === p}
            title={p === "memory" ? "See and correct what the AI remembers" : "Ask a question outside the story"}
            className={`rounded border min-h-10 px-3.5 text-[13px] hover:border-gold hover:text-gold ${
              panel === p ? "border-gold text-gold" : "border-border text-foreground"
            }`}
          >
            {p === "memory" ? "Memory" : "Ask"}
          </button>
        ))}
        <button
          onClick={onBook}
          title="Your painted scenes, your own pictures for the story, the places you have been, and who is bound to whom"
          className="min-h-10 rounded border border-border px-3.5 text-[13px] text-foreground hover:border-gold hover:text-gold"
        >
          Pictures, map, people
        </button>
        <div className="relative">
          <button
            onClick={() => setPaceOpen((o) => !o)}
            className="rounded border border-border min-h-10 px-3.5 text-[13px] text-foreground hover:border-gold hover:text-gold"
            title="Adjust how fast your fortune scales"
          >
            Fortune: <span className="text-gold">{currentPace.label}</span>
          </button>
          {paceOpen && (
            <div className="absolute left-0 top-full z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded border border-border bg-popover p-2 shadow-gold">
              {PACE_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPace(p.id)}
                  className={`block w-full rounded px-3 py-2 text-left transition-colors hover:bg-secondary ${
                    p.id === campaign.setup.pace ? "bg-secondary/60" : ""
                  }`}
                >
                  <div className={`font-serif text-sm ${p.id === campaign.setup.pace ? "text-gold" : "text-foreground"}`}>
                    {p.label}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{p.blurb}</div>
                </button>
              ))}
            </div>
          )}
        </div>
        <NarratorMenu />
        <SoundMenu />
        <StoryAiMenu />
        <BackupMenu onLoaded={onImported} />
        <button
          onClick={() => setOpen((o) => !o)}
          className="rounded border border-border min-h-10 px-3.5 text-[13px] text-foreground hover:border-gold hover:text-gold"
        >
          Chronicles ({allCampaigns.length})
        </button>
        <button
          onClick={onNew}
          className="rounded border border-gold/50 bg-gold/10 min-h-10 px-3.5 text-[13px] text-gold hover:bg-gold/20"
        >
          + New
        </button>

        {open && (
          <div className="absolute left-0 top-full z-20 mt-2 max-h-[65vh] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto rounded border border-border bg-popover p-2 shadow-gold">
            {allCampaigns.length === 0 && (
              <div className="p-3 text-sm text-muted-foreground">No chronicles yet.</div>
            )}

            {asTree(allCampaigns).map(({ campaign: c, depth }) => (
              <div
                key={c.id}
                style={{ paddingLeft: `${0.5 + depth}rem` }}
                className={`flex items-center gap-2 rounded px-2 py-2 transition-colors hover:bg-secondary ${
                  c.id === campaign.id ? "bg-secondary/60" : ""
                }`}
              >
                <button
                  onClick={() => {
                    storage.setActive(c.id);
                    onSwitch(c.id);
                    setOpen(false);
                  }}
                  className="flex-1 text-left"
                >
                  <div className="font-serif text-base text-foreground">{depth > 0 && <span className="text-gold-soft">↳ </span>}{c.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {c.setup.era && `${c.setup.era} · `}{c.messages.length} turns{c.branch && ` · split off after ${c.branch.at}`}
                  </div>
                </button>
                {confirmId === c.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(c.id);
                        setConfirmId(null);
                        setNotice(`"${c.title}" was deleted.`);
                      }}
                      className="rounded border border-destructive bg-destructive/10 px-2 py-1 text-xs text-destructive"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmId(null);
                      }}
                      className="rounded border border-border px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmId(c.id);
                    }}
                    className="rounded border border-border px-2 py-1 text-xs text-muted-foreground transition hover:border-destructive hover:text-destructive"
                    title="Delete chronicle"
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}


            <div className="mt-2 border-t border-border pt-2">
              <div className="px-2 pb-1 text-xs text-muted-foreground">
                Backup
              </div>
              <button
                onClick={exportOne}
                className="block w-full rounded px-2 py-2 text-left text-sm text-foreground transition-colors hover:bg-secondary"
              >
                Save this chronicle to a file
              </button>
              <button
                onClick={exportAll}
                className="block w-full rounded px-2 py-2 text-left text-sm text-foreground transition-colors hover:bg-secondary"
              >
                Save all chronicles to a file
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                className="block w-full rounded px-2 py-2 text-left text-sm text-foreground transition-colors hover:bg-secondary"
              >
                Restore from a file…
              </button>
              <p className="px-2 pb-1 pt-1 text-[11px] leading-snug text-muted-foreground">
                Chronicles live in this browser. The Backup button saves them to a folder by itself.
                Use a file to carry them to another device.
              </p>
            </div>
          </div>
        )}

        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          onChange={onFile}
          className="hidden"
        />

        {notice && (
          <div
            className="absolute left-0 top-full z-30 mt-2 w-96 max-w-[calc(100vw-2rem)] rounded border border-gold/40 bg-popover px-3 py-2 text-xs text-foreground"
          >
            {notice}
          </div>
        )}
      </div>
    </header>

  );
}
