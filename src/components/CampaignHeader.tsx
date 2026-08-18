import { useEffect, useRef, useState } from "react";
import type { Campaign, Pace } from "@/lib/types";
import { PACE_OPTIONS } from "@/lib/types";
import { storage, downloadExport, safeFilename } from "@/lib/storage";

interface Props {
  campaign: Campaign;
  allCampaigns: Campaign[];
  onSwitch: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onUpdate: (c: Campaign) => void;
  onImported: () => void;
}

function relativeTime(ts: number): string {
  const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (secs < 10) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export function CampaignHeader({
  campaign,
  allCampaigns,
  onSwitch,
  onNew,
  onDelete,
  onUpdate,
  onImported,
}: Props) {
  const [open, setOpen] = useState(false);
  const [paceOpen, setPaceOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => {
      setSavedAt(storage.savedAt());
      setSaveError(storage.lastError());
    };
    sync();
    const unsub = storage.subscribe(sync);
    const t = setInterval(sync, 20000);
    return () => {
      unsub();
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const currentPace = PACE_OPTIONS.find((p) => p.id === campaign.setup.pace) ?? PACE_OPTIONS[1];

  const setPace = (pace: Pace) => {
    const next: Campaign = { ...campaign, setup: { ...campaign.setup, pace } };
    storage.save(next);
    onUpdate(next);
    setPaceOpen(false);
  };

  const exportOne = () => {
    downloadExport(
      storage.exportData(campaign.id),
      `${safeFilename(campaign.title)}.chronicle.json`,
    );
    setOpen(false);
    setNotice("Chronicle saved to your downloads.");
  };

  const exportAll = () => {
    downloadExport(storage.exportData(), `all-chronicles-${safeFilename(new Date().toISOString().slice(0, 10))}.chronicle.json`);
    setOpen(false);
    setNotice(`All ${allCampaigns.length} chronicles saved to your downloads.`);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const result = storage.importData(await file.text());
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
    <header className="flex items-center justify-between border-b border-border bg-background/80 px-6 py-3 backdrop-blur">
      <div className="flex items-center gap-4">
        <div className="font-serif text-xs uppercase tracking-[0.4em] text-gold">Chronicle</div>
        <div className="h-4 w-px bg-border" />
        <div>
          <div className="font-serif text-lg leading-tight text-foreground">{campaign.title}</div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            {campaign.setup.era} · {campaign.setup.setting || "—"}
            {saveError ? (
              <span className="ml-2 text-destructive">· not saved</span>
            ) : savedAt ? (
              <span className="ml-2 text-gold/70">· saved {relativeTime(savedAt)}</span>
            ) : null}
          </div>
        </div>

      </div>
      <div className="relative flex items-center gap-2">
        <div className="relative">
          <button
            onClick={() => setPaceOpen((o) => !o)}
            className="rounded border border-border px-3 py-1.5 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:border-gold hover:text-gold"
            title="Adjust how fast your fortune scales"
          >
            Pace: <span className="text-gold">{currentPace.label}</span>
          </button>
          {paceOpen && (
            <div className="absolute right-0 top-full z-20 mt-2 w-80 rounded border border-border bg-popover p-2 shadow-gold">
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
        <button
          onClick={() => setOpen((o) => !o)}
          className="rounded border border-border px-3 py-1.5 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:border-gold hover:text-gold"
        >
          Chronicles ({allCampaigns.length})
        </button>
        <button
          onClick={onNew}
          className="rounded border border-gold/50 bg-gold/10 px-3 py-1.5 text-xs uppercase tracking-[0.2em] text-gold hover:bg-gold/20"
        >
          + New
        </button>

        {open && (
          <div className="absolute right-0 top-full z-20 mt-2 w-96 rounded border border-border bg-popover p-2 shadow-gold">
            {allCampaigns.length === 0 && (
              <div className="p-3 text-sm text-muted-foreground">No chronicles yet.</div>
            )}

            {allCampaigns.map((c) => (
              <div
                key={c.id}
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
                  <div className="font-serif text-base text-foreground">{c.title}</div>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    {c.setup.era} · {c.messages.length} turns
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
                      className="rounded border border-destructive bg-destructive/10 px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-destructive"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmId(null);
                      }}
                      className="rounded border border-border px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground"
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
                    className="rounded border border-border px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground transition hover:border-destructive hover:text-destructive"
                    title="Delete chronicle"
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}


            <div className="mt-2 border-t border-border pt-2">
              <div className="px-2 pb-1 text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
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
                Chronicles live in this browser. Export a file to keep them safe or carry them to
                another device.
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

        {(notice || saveError) && (
          <div
            className={`absolute right-0 top-full z-30 mt-2 w-96 rounded border px-3 py-2 text-xs ${
              saveError
                ? "border-destructive/50 bg-destructive/10 text-destructive"
                : "border-gold/40 bg-popover text-foreground"
            }`}
          >
            {saveError ?? notice}
          </div>
        )}
      </div>
    </header>

  );
}
