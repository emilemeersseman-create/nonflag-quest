import { useState } from "react";
import { storage } from "@/lib/storage";
import type { Campaign, Pace, Picture } from "@/lib/types";
import { PACE_OPTIONS } from "@/lib/types";
import { PictureUpload } from "@/components/PictureUpload";
import { PictureAttachment } from "@/components/PictureAttachment";
import { Button } from "@/components/ui/button";

const PRESETS = [
  {
    title: "Broke in Brooklyn",
    persona: "A young immigrant who just landed in New York with a rucksack, no money and no contacts.",
    era: "Present day, early morning",
    setting: "Brooklyn, New York — bodegas, gig work, landlords and hustlers.",
    tone: "Gritty, modern, dialogue-heavy.",
  },
  {
    title: "The Back Room",
    persona: "A small-time fixer trying to go legitimate while old debts keep calling.",
    era: "Present day, late evening",
    setting: "A rain-slick city of card games, favours and dangerous friends.",
    tone: "Noir, tense, conversational.",
  },
  {
    title: "First Day, Big Firm",
    persona: "A hungry junior analyst on their first day at a ruthless investment firm.",
    era: "Present day, 7:42 AM",
    setting: "Glass towers, trading floors, ambitious colleagues who smile too much.",
    tone: "Sharp, fast, corporate.",
  },
];


export function CampaignSetup({
  onStart,
  onCancel,
}: {
  onStart: (c: Campaign) => void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [persona, setPersona] = useState("");
  const [era, setEra] = useState("");
  const [setting, setSetting] = useState("");
  const [tone, setTone] = useState("Gritty, modern, dialogue-heavy.");
  const [pace, setPace] = useState<Pace>("grounded");
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [uploading, setUploading] = useState(false);

  const usePreset = (p: typeof PRESETS[number]) => {
    setTitle(p.title);
    setPersona(p.persona);
    setEra(p.era);
    setSetting(p.setting);
    setTone(p.tone);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!persona.trim() || !era.trim() || uploading) return;
    const c = storage.create(
      { persona: persona.trim(), era: era.trim(), setting: setting.trim(), tone: tone.trim(), pace, pictures },
      title.trim() || persona.slice(0, 40),
    );
    onStart(c);
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      {onCancel && (
        <Button
          type="button"
          onClick={onCancel}
          className="mb-6 rounded border border-border px-3 py-1.5 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:border-gold hover:text-gold"
        >
          ← Back to chronicles
        </Button>
      )}
      <div className="mb-12 text-center">
        <div className="divider-ornament mb-6 text-sm uppercase tracking-[0.4em]">
          <span>Quest</span>
        </div>
        <h1 className="font-serif text-4xl font-medium text-gold sm:text-6xl">Begin a Quest</h1>
        <p className="mt-4 font-serif text-lg italic text-muted-foreground">
          One scene at a time. Talk your way up from nothing.
        </p>
      </div>



      <div className="mb-10">
        <p className="mb-3 text-xs uppercase tracking-[0.3em] text-muted-foreground">Or choose a starting point</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {PRESETS.map((p) => (
            <button
              key={p.title}
              type="button"
              onClick={() => usePreset(p)}
              className="group rounded border border-border bg-card p-4 text-left transition-all hover:border-gold hover:shadow-gold"
            >
              <div className="font-serif text-lg text-foreground group-hover:text-gold-soft">{p.title}</div>
              <div className="mt-1 text-xs text-muted-foreground">{p.era} · {p.setting.split(",")[0]}</div>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={submit} className="space-y-5 rounded border border-border bg-card/60 p-4 shadow-gold sm:p-8">
        <div>
          <span className="mb-2 block text-xs uppercase tracking-[0.25em] text-muted-foreground">Campaign pictures</span>
          <div className="flex flex-wrap gap-2">
            {pictures.map((picture) => <PictureAttachment key={picture.path} picture={picture} onRemove={() => setPictures((items) => items.filter((item) => item.path !== picture.path))} />)}
          </div>
          <PictureUpload onBusyChange={setUploading} onUploaded={(picture) => setPictures((items) => [...items, picture])} />
        </div>
        <Field label="Quest title (optional)">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="The Brooklyn Run"
            className="w-full rounded border border-border bg-input px-3 py-2 font-serif text-base text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none"
          />
        </Field>
        <Field label="Who are you?" required>
          <textarea
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
            rows={3}
            placeholder="A broke 22-year-old who just stepped off the bus with one bag…"
            className="w-full rounded border border-border bg-input px-3 py-2 font-serif text-base text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none"
            required
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="When" required>
            <input
              value={era}
              onChange={(e) => setEra(e.target.value)}
              placeholder="Present day, early morning"
              className="w-full rounded border border-border bg-input px-3 py-2 font-serif text-base text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none"
              required
            />
          </Field>
          <Field label="Setting">
            <input
              value={setting}
              onChange={(e) => setSetting(e.target.value)}
              placeholder="Brooklyn, New York"
              className="w-full rounded border border-border bg-input px-3 py-2 font-serif text-base text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none"
            />
          </Field>
        </div>
        <Field label="Tone">
          <input
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            className="w-full rounded border border-border bg-input px-3 py-2 font-serif text-base text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none"
          />
        </Field>

        <Field label="Pacing — how fast does your fortune grow?">
          <div className="grid gap-2 sm:grid-cols-2">
            {PACE_OPTIONS.map((p) => {
              const active = pace === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPace(p.id)}
                  className={`rounded border p-3 text-left transition-all ${
                    active
                      ? "border-gold bg-gold/10 shadow-gold"
                      : "border-border bg-input hover:border-gold/50"
                  }`}
                >
                  <div className={`font-serif text-base ${active ? "text-gold" : "text-foreground"}`}>
                    {p.label}
                  </div>
                  <div className="mt-0.5 text-xs leading-snug text-muted-foreground">{p.blurb}</div>
                </button>
              );
            })}
          </div>
        </Field>

        <Button
          type="submit"
          disabled={uploading}
          className="w-full rounded bg-gradient-gold px-6 py-3 font-serif text-lg font-medium tracking-wide text-ink shadow-gold transition-transform hover:scale-[1.01] active:scale-[0.99]"
        >
          Begin
        </Button>
      </form>
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs uppercase tracking-[0.25em] text-muted-foreground">
        {label}{required && <span className="ml-1 text-gold">*</span>}
      </span>
      {children}
    </label>
  );
}
