import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { uploadPicture } from "@/lib/pictures";
import type { Picture } from "@/lib/types";

/** Lets the box beside the button hand over pictures that were pasted into it. */
export interface PictureUploadHandle {
  add: (files: File[]) => void;
}

interface Props {
  onUploaded: (picture: Picture) => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}

export const PictureUpload = forwardRef<PictureUploadHandle, Props>(function PictureUpload({ onUploaded, onBusyChange, disabled = false }, ref) {
  /** Pasted before signing in, and added right after. */
  const waiting = useRef<File[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [error, setError] = useState("");
  const choose = async () => {
    setError("");
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setSignIn(true); return; }
    inputRef.current?.click();
  };
  const upload = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true); onBusyChange?.(true); setError("");
    try { for (const file of files) onUploaded(await uploadPicture(file)); }
    catch (error) { setError(error instanceof Error ? error.message : "Picture upload failed."); }
    finally { setBusy(false); onBusyChange?.(false); }
  };
  useImperativeHandle(ref, () => ({
    add: (files) => {
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (session) return upload(files);
        waiting.current = files;
        setSignIn(true);
      });
    },
  }));
  const authenticate = async (provider: "google" | "lovable") => {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
      if (result.error) throw result.error;
      if (!result.redirected) { setSignIn(false); await upload(waiting.current.splice(0)); }
    } catch { setError("Sign-in could not be completed. Please try again."); }
    finally { setBusy(false); }
  };
  return (
    <div className="min-w-0">
      <Button type="button" variant="outline" size="icon" disabled={disabled || busy} onClick={() => void choose()} aria-label="Upload picture" title="Upload picture" className="border-gold/40 text-primary">
        {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}
      </Button>
      <input ref={inputRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" aria-label="Picture file" onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        void upload(files);
      }} />
      {error && <p role="alert" className="mt-2 max-w-xs text-xs text-destructive">{error}</p>}
      <Dialog open={signIn} onOpenChange={(open) => { setSignIn(open); if (!open) waiting.current = []; }}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Keep your pictures private</DialogTitle>
          <DialogDescription>Sign in to upload and view your pictures. Your chronicles stay in this browser.</DialogDescription>
          <Button type="button" variant="outline" className="gap-2.5 border-google-border bg-google-background px-3 text-sm font-medium text-google-foreground hover:bg-google-background hover:text-google-foreground [&_svg]:size-[18px]" disabled={busy} onClick={() => void authenticate("google")}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            Continue with Google
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void authenticate("lovable")}><LovableMark />Continue with Lovable</Button>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
});
