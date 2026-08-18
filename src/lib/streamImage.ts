import { createParser } from "eventsource-parser";
import { flushSync } from "react-dom";

function extractB64(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const p = payload as Record<string, unknown>;
  if (typeof p["b64_json"] === "string") return p["b64_json"];
  const data = p["data"];
  if (Array.isArray(data)) {
    for (const item of data) {
      const b = extractB64(item);
      if (b) return b;
    }
  } else if (data && typeof data === "object") {
    return extractB64(data);
  }
  const image = p["image"];
  if (image) return extractB64(image);
  return undefined;
}

export async function streamImage(
  endpoint: string,
  body: unknown,
  onFrame: (dataUrl: string, isFinal: boolean) => void,
): Promise<void> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    throw new Error(`Image generation failed: ${res.status} ${await res.text().catch(() => "")}`);
  }

  let sawImage = false;
  let lastUrl: string | undefined;
  let finalDelivered = false;
  let sawCompleted = false;
  let streamError: string | undefined;

  const parser = createParser({
    onEvent(event) {
      let payload: unknown;
      try {
        payload = JSON.parse(event.data) as unknown;
      } catch {
        return;
      }
      const type =
        event.event ??
        (payload && typeof payload === "object"
          ? ((payload as { type?: string }).type ?? "")
          : "");

      if (type === "error") {
        streamError =
          (payload as { error?: { message?: string } } | undefined)?.error?.message ??
          "Image generation failed";
        return;
      }

      const b64 = extractB64(payload);
      const isFinal = type === "image_generation.completed";
      if (isFinal) sawCompleted = true;
      if (!b64) return;
      sawImage = true;
      lastUrl = `data:image/png;base64,${b64}`;
      if (isFinal) finalDelivered = true;
      const url = lastUrl;
      flushSync(() => {
        onFrame(url, isFinal);
      });
    },
  });

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.feed(value);
    }
  } finally {
    reader.cancel().catch(() => {});
  }

  if (sawImage && !finalDelivered && lastUrl) {
    const url = lastUrl;
    flushSync(() => {
      onFrame(url, true);
    });
    finalDelivered = true;
  }

  if (streamError && !sawImage) throw new Error(streamError);
  if (!sawImage) {
    throw new Error(
      sawCompleted
        ? "The image model returned no picture for this scene — it likely declined the content. Try a different moment."
        : "Image stream ended before the illustration was finished",
    );
  }
}

