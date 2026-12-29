import type { Campaign, WorldState } from "./types";
import { emptyWorld } from "./types";
import { RECENT } from "./undo";
import { readCharacters } from "./characters";
import { readLeverage, readMatters } from "./dealings";
import { createSaves } from "./saves";
import type { NewCampaign } from "./new-campaign";

const KEY = "chronicle.campaigns.v1";
const BACKUP_KEY = "chronicle.campaigns.backup.v1";

export const EXPORT_FORMAT = "chronicle.export.v1";

export interface ChronicleExport {
  format: typeof EXPORT_FORMAT;
  exportedAt: number;
  campaigns: Campaign[];
}

/** A saved record made safe to use, also one from before some of its lists existed. */
function readWorld(saved?: WorldState): WorldState {
  const world = { ...emptyWorld(), ...(saved ?? {}) };
  return {
    ...world,
    characters: readCharacters(world.characters),
    matters: readMatters(world.matters),
    leverage: readLeverage(world.leverage),
  };
}

function normalize(c: Campaign): Campaign {
  if (!c.setup.pace) c.setup.pace = "grounded";
  c.world = readWorld(c.world);
  c.checkpoints = c.checkpoints?.map((k) => ({ ...k, world: readWorld(k.world) }));
  if (!Array.isArray(c.messages)) c.messages = [];
  if (typeof c.summarizedThrough !== "number") c.summarizedThrough = -1;
  if (typeof c.summary !== "string") c.summary = "";
  return c;
}

function parse(raw: string | null): Campaign[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.map(normalize);
  } catch {
    return null;
  }
}

const saves = createSaves(
  {
    // The backup is only for when the main copy is missing or corrupt.
    read: () => parse(localStorage.getItem(KEY)) ?? parse(localStorage.getItem(BACKUP_KEY)) ?? [],
    // This small storage has no room for the older records.
    write: (list) =>
      localStorage.setItem(
        KEY,
        JSON.stringify(list.map((c) => ({ ...c, checkpoints: c.checkpoints?.slice(-RECENT), portraits: undefined, places: undefined, narrator: c.narrator && { ...c.narrator, image: undefined } }))),
      ),
    spareKeys: [BACKUP_KEY],
  },
  normalize,
  (c) => JSON.stringify(exportOf([c])),
  (text) => {
    const file = JSON.parse(text) as Partial<ChronicleExport> | null;
    const c = file?.format === EXPORT_FORMAT ? file.campaigns?.[0] : undefined;
    return c && typeof c.id === "string" && c.setup ? normalize(c) : null;
  },
);

/** Earlier records are only for undo, so a file goes without them. */
function exportOf(campaigns: Campaign[]): ChronicleExport {
  return {
    format: EXPORT_FORMAT,
    exportedAt: Date.now(),
    campaigns: campaigns.map((c) => ({ ...c, checkpoints: undefined })),
  };
}

export const storage = {
  ...saves,
  create(start: NewCampaign): Campaign {
    const c = saves.save({
      id: crypto.randomUUID(),
      ...start,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
      summary: "",
      summarizedThrough: -1,
    });
    saves.setActive(c.id);
    return c;
  },

  /** Build a portable snapshot of one chronicle, or all of them. */
  exportData(id?: string): ChronicleExport {
    return exportOf(saves.list().filter((c) => !id || c.id === id));
  },

  /**
   * Merge an exported snapshot back in. Chronicles with a matching id are
   * replaced only when the imported copy is newer; unknown ids are added.
   */
  importData(raw: string): { added: number; updated: number; skipped: number } {
    const parsed = JSON.parse(raw) as ChronicleExport | Campaign[];
    const incoming: Campaign[] = Array.isArray(parsed)
      ? parsed
      : parsed?.format === EXPORT_FORMAT && Array.isArray(parsed.campaigns)
        ? parsed.campaigns
        : (() => {
            throw new Error("That file isn't a Chronicle export.");
          })();

    let added = 0;
    let updated = 0;
    let skipped = 0;

    for (const candidate of incoming) {
      if (!candidate || typeof candidate.id !== "string" || !candidate.setup) {
        skipped++;
        continue;
      }
      const c = normalize({ ...candidate });
      const existing = saves.get(c.id);
      if (!existing) {
        saves.save(c);
        added++;
      } else if ((c.updatedAt ?? 0) > existing.updatedAt) {
        saves.save(c);
        updated++;
      } else {
        skipped++;
      }
    }

    return { added, updated, skipped };
  },
};

/** Trigger a browser download of the given chronicles as a .json file. */
export function downloadExport(data: ChronicleExport, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function safeFilename(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "chronicle"
  );
}
