import { createFileRoute } from "@tanstack/react-router";

interface Body {
  scene: string;
}

export const Route = createFileRoute("/api/generate-scene-image")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json()) as Body;
        const key = process.env["LOVABLE_API_KEY"];
        if (!key) return new Response("Missing LOVABLE_API_KEY", { status: 500 });

        const scene = (body.scene ?? "").slice(0, 12000);
        if (!scene.trim()) return new Response("Missing scene", { status: 400 });

        const visualPrompt = [
          "Create a literal cinematic illustration of the following fictional scene.",
          "Depict only visible details stated in the scene; do not invent a bar, table, extra characters, or a different location.",
          "All people are fictional adults. Keep intimate areas fully covered by the clothing, towel, objects, or framing described.",
          "Do not render dialogue, captions, interface text, or the status block as text in the image.",
          "Scene:",
          scene,
        ].join("\n\n");

        const callGateway = () =>
          fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "openai/gpt-image-2",
              prompt: visualPrompt,
              quality: "low",
              size: "1024x1024",
              n: 1,
              stream: true,
              partial_images: 1,
            }),
          });

        const MAX_ATTEMPTS = 3;
        let lastError = "Service temporarily unavailable";

        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
          if (attempt > 0) await new Promise((r) => setTimeout(r, 400 * attempt));

          let upstream: Response;
          try {
            upstream = await callGateway();
          } catch (e) {
            lastError = e instanceof Error ? e.message : "Network error";
            continue;
          }

          if (!upstream.ok || !upstream.body) {
            const text = await upstream.text().catch(() => "");
            // Retry transient upstream/server failures; surface everything else.
            if (upstream.status >= 500 || upstream.status === 429) {
              lastError = text || `Upstream ${upstream.status}`;
              continue;
            }
            return new Response(text, { status: upstream.status });
          }

          // Failures also arrive in-band on a 200 SSE stream. Peek at the first
          // chunk: if it's an immediate error event with no image yet, retry.
          const reader = upstream.body.getReader();
          const first = await reader.read().catch(() => ({ done: true, value: undefined }) as const);
          const head = first.value ? new TextDecoder().decode(first.value) : "";

          if (!first.done && head.includes('"type":"error"') && !head.includes("b64_json")) {
            lastError = head;
            void reader.cancel().catch(() => {});
            continue;
          }

          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              if (first.value) controller.enqueue(first.value);
              if (first.done) controller.close();
            },
            async pull(controller) {
              const { done, value } = await reader.read();
              if (done) controller.close();
              else controller.enqueue(value);
            },
            cancel() {
              void reader.cancel().catch(() => {});
            },
          });

          return new Response(stream, {
            headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
          });
        }

        return new Response(
          `event: error\ndata: ${JSON.stringify({
            type: "error",
            error: {
              message:
                "The illustration service could not render this scene. Try again in a moment.",
              detail: lastError.slice(0, 300),
            },
          })}\n\n`,
          { status: 200, headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } },
        );

      },
    },
  },
});
