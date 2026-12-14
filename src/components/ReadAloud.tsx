import { useEffect, useRef, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { selectFemaleVoice, spokenText } from "@/lib/speech";

export function ReadAloud({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => {
    // Warm up asynchronously loaded device voices without starting playback.
    window.speechSynthesis?.getVoices();
    return () => { if (utteranceRef.current) window.speechSynthesis?.cancel(); };
  }, []);
  const play = () => {
    setError("");
    if (!("speechSynthesis" in window)) { setError("Read-aloud is not supported by this browser."); return; }
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
    const voice = selectFemaleVoice(window.speechSynthesis.getVoices());
    if (!voice) { setError("No English female voice is available yet. Enable one in your device's speech settings, then try again."); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spokenText(text));
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.95;
    utterance.onend = () => { setSpeaking(false); utteranceRef.current = null; };
    utterance.onerror = (event) => { setSpeaking(false); utteranceRef.current = null; if (event.error !== "interrupted" && event.error !== "canceled") setError("Playback failed. Please try again."); };
    utteranceRef.current = utterance;
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };
  return <div><Button type="button" variant="outline" size="icon" className="border-gold/40 text-primary" onClick={play} aria-label={speaking ? "Stop reading" : "Read aloud in a female voice"} title={speaking ? "Stop reading" : "Read aloud in a female voice"}>{speaking ? <Square /> : <Volume2 />}</Button>{error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}</div>;
}