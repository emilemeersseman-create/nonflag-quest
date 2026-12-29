import type { Campaign } from "./types";
import { emptyWorld } from "./types";
import { readCharacters } from "./characters";

const KEY = "chronicle.campaigns.v1";
const BACKUP_KEY = "chronicle.campaigns.backup.v1";
const ACTIVE = "chronicle.activeId.v1";
const SAVED_AT = "chronicle.savedAt.v1";

export const EXPORT_FORMAT = "chronicle.export.v1";

export interface ChronicleExport {
  format: typeof EXPORT_FORMAT;
  exportedAt: number;
  campaigns: Campaign[];
}

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

function normalize(c: Campaign): Campaign {
  if (!c.setup.pace) c.setup.pace = "grounded";
  if (!c.world) c.world = emptyWorld();
  c.world.characters = readCharacters(c.world.characters);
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

function read(): Campaign[] {
  if (typeof window === "undefined") return [];
  const primary = parse(localStorage.getItem(KEY));
  if (primary) return primary;
  // Primary store is missing or corrupt — fall back to the last good backup.
  const backup = parse(localStorage.getItem(BACKUP_KEY));
  if (backup && backup.length > 0) {
    try {
      localStorage.setItem(KEY, JSON.stringify(backup));
    } catch { /* ignore */ }
    return backup;
  }
  return [];
}

let lastWriteError: string | null = null;

function write(list: Campaign[]) {
  const payload = JSON.stringify(list);
  try {
    // Keep the previous good state as a backup before overwriting.
    const previous = localStorage.getItem(KEY);
    if (previous) localStorage.setItem(BACKUP_KEY, previous);
    localStorage.setItem(KEY, payload);
    localStorage.setItem(SAVED_AT, String(Date.now()));
    lastWriteError = null;
  } catch (e) {
    // Usually quota exhaustion. Drop the backup copy and retry once.
    try {
      localStorage.removeItem(BACKUP_KEY);
      localStorage.setItem(KEY, payload);
      localStorage.setItem(SAVED_AT, String(Date.now()));
      lastWriteError = null;
    } catch {
      lastWriteError =
        e instanceof Error && /quota/i.test(e.message)
          ? "Browser storage is full — export your chronicle to a file before continuing."
          : "This browser refused to save. Export your chronicle to a file to keep it safe.";
    }
  }
  emit();
}

export const storage = {
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  lastError(): string | null {
    return lastWriteError;
  },
  savedAt(): number | null {
    if (typeof window === "undefined") return null;
    const raw = localStorage.getItem(SAVED_AT);
    return raw ? Number(raw) : null;
  },
  list(): Campaign[] {
    return read().sort((a, b) => b.updatedAt - a.updatedAt);
  },
  get(id: string): Campaign | undefined {
    return read().find((c) => c.id === id);
  },
  save(c: Campaign) {
    const list = read();
    const i = list.findIndex((x) => x.id === c.id);
    c.updatedAt = Date.now();
    if (i >= 0) list[i] = c;
    else list.push(c);
    write(list);
  },
  remove(id: string) {
    write(read().filter((c) => c.id !== id));
    if (this.activeId() === id) this.setActive(null);
  },
  activeId(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(ACTIVE);
  },
  setActive(id: string | null) {
    if (id) localStorage.setItem(ACTIVE, id);
    else localStorage.removeItem(ACTIVE);
  },
  create(setup: Campaign["setup"], title: string): Campaign {
    const c: Campaign = {
      id: crypto.randomUUID(),
      title,
      setup,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
      summary: "",
      summarizedThrough: -1,
      world: emptyWorld(),
    };
    this.save(c);
    this.setActive(c.id);
    return c;
  },

  /** Build a portable snapshot of one chronicle, or all of them. */
  exportData(id?: string): ChronicleExport {
    const all = read();
    return {
      format: EXPORT_FORMAT,
      exportedAt: Date.now(),
      campaigns: id ? all.filter((c) => c.id === id) : all,
    };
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

    const list = read();
    let added = 0;
    let updated = 0;
    let skipped = 0;

    for (const candidate of incoming) {
      if (!candidate || typeof candidate.id !== "string" || !candidate.setup) {
        skipped++;
        continue;
      }
      const c = normalize({ ...candidate });
      const i = list.findIndex((x) => x.id === c.id);
      if (i === -1) {
        list.push(c);
        added++;
      } else if ((c.updatedAt ?? 0) > (list[i].updatedAt ?? 0)) {
        list[i] = c;
        updated++;
      } else {
        skipped++;
      }
    }

    write(list);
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
