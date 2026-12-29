import { useEffect, useState } from "react";
import { BigPicture } from "@/components/BigPicture";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import type { Picture } from "@/lib/types";

export function PictureAttachment({ picture, onRemove, compact = false }: { picture: Picture; onRemove?: () => void; compact?: boolean }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    const load = async () => {
      setError(false);
      const { data, error: downloadError } = await supabase.storage.from("campaign-pictures").download(picture.path);
      if (!active) return;
      if (downloadError || !data) { setError(true); return; }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(data);
      setUrl(objectUrl);
    };
    void load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => { void load(); });
    return () => { active = false; subscription.unsubscribe(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [picture.path]);
  return (
    <figure className={`relative my-2 overflow-hidden rounded border border-gold/30 ${compact ? "w-24" : "max-w-sm"}`}>
      {url ? <BigPicture src={url} alt={picture.name} className="block w-full"><img src={url} alt={picture.name} className={compact ? "h-24 w-24 object-cover" : "max-h-72 w-full object-contain"} /></BigPicture>
        : <div className="p-4 text-xs text-muted-foreground">{error ? "Sign in with the picture owner's account to view this picture." : "Loading picture…"}</div>}
      {onRemove && <Button type="button" variant="outline" size="icon" onClick={onRemove} aria-label={`Remove ${picture.name}`} title="Remove picture" className="absolute right-1 top-1"><X /></Button>}
    </figure>
  );
}