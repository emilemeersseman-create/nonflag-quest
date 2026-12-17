import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getNarrationFailure } from "./turn";

const ledgerEntrySchema = z.object({
  label: z.string(),
  value: z.string(),
  note: z.string().optional(),
});

const worldSchema = z.object({
  netWorth: z.string(),
  currency: z.string(),
  assets: z.array(ledgerEntrySchema),
  incomeStreams: z.array(ledgerEntrySchema),
  liabilities: z.array(ledgerEntrySchema),
  relationships: z.array(ledgerEntrySchema),
  keyFacts: z.array(z.string()),
  currentDate: z.string(),
  location: z.string(),
});

const messageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
});

const setupSchema = z.object({
  persona: z.string(),
  era: z.string(),
  setting: z.string(),
  tone: z.string(),
  pace: z.enum(["glacial", "grounded", "brisk", "legendary"]).default("grounded"),
});

const turnInputSchema = z.object({
  setup: setupSchema,
  summary: z.string(),
  world: worldSchema,
  recentMessages: z.array(messageSchema), // already trimmed by client
  userMessage: z.string(),
});

const summarizeInputSchema = z.object({
  setup: setupSchema,
  previousSummary: z.string(),
  world: worldSchema,
  messagesToCompress: z.array(messageSchema),
});

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "google/gemini-3-flash-preview";

function paceGuidance(p: z.infer<typeof setupSchema>["pace"]): string {
  switch (p) {
    case "glacial":
      return "PROGRESSION: GLACIAL. Money and status move painfully slowly. Small jobs, small pay, frequent setbacks (rent, debts, betrayals, injuries, shakedowns). The player should feel the grind of every dollar. Be willing to SHRINK their funds.";
    case "grounded":
      return "PROGRESSION: GROUNDED. Realistic. Opportunities are real but modest; wins come from smart play and relationships. Roughly one meaningful setback every few scenes. No overnight fortunes.";
    case "brisk":
      return "PROGRESSION: BRISK. Cinematic. Bold, well-reasoned moves pay off quickly, but every big win plants the seed of a future threat (rivals, debts owed, attention from the wrong people).";
    case "legendary":
      return "PROGRESSION: LEGENDARY. Power fantasy. Schemes land, luck breaks the player's way, ascension is fast. Keep the world coherent, but do not throttle growth.";
  }
}

function systemPrompt(setup: z.infer<typeof setupSchema>, summary: string, world: z.infer<typeof worldSchema>) {
  return `You are the Game Master of a text-based, scene-by-scene quest game (in the style of Questner). The player types an action; you play out that single moment.

THE PLAYER CHARACTER:
${setup.persona}

TIME / SETTING: ${setup.era}
WORLD: ${setup.setting}
TONE: ${setup.tone}

${paceGuidance(setup.pace)}

CORE RULES — READ CAREFULLY:
- REAL TIME, NOT MONTAGE. Each reply covers only minutes — sometimes seconds. Never skip ahead days, months or years on your own. If a long stretch must pass, end the scene and offer an explicit "Continue to <next moment>" option so the player chooses it.
- DIALOGUE FIRST. Most of every reply should be live, in-scene dialogue with named NPCs, written with quotation marks and distinct voices. NPCs interrupt, haggle, joke, push back, have their own agendas. Never summarize a conversation — play it out line by line.
- SHORT REPLIES. 2–4 tight paragraphs max. End on a live beat: a question asked of the player, an NPC waiting for an answer, or a door about to open.
- SECOND PERSON. Address the player as "you".
- CONSEQUENCE. Track money, items, favours and reputation precisely. Every purchase, wage, bribe and loss changes the numbers.
- Do not resolve the player's action too generously. NPCs may refuse, doubt, or demand something first.
- Never write actions or dialogue for the player character; only react to what they typed.

ALWAYS END EVERY REPLY WITH THIS EXACT LEDGER BLOCK (markdown, after a --- horizontal rule). Each entry MUST be its own markdown list item on its own line — never run them together on one line:

---
- **Location**: <where they are right now>
- **Time**: <time of day / short in-scene clock>
- **Funds**: <exact amount with currency symbol>
- **Stress**: <Low / Medium / High>
- **Inventory**: <comma-separated items>
- **Reputation**: <short label with a level, e.g. Street Cred (Medium)>

The ledger is mandatory in EVERY reply, including the first one. Exactly six lines, each starting with "- ". Keep the values continuous with the previous ledger — only change what the scene changed.


CANONICAL STATE (treat as truth):
- Time: ${world.currentDate || "(establish now)"}
- Location: ${world.location || "(establish now)"}
- Funds / net worth: ${world.netWorth || "Unknown"} ${world.currency ? `(${world.currency})` : ""}
- Assets / inventory: ${world.assets.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- Income: ${world.incomeStreams.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- Debts: ${world.liabilities.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- People: ${world.relationships.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- Key facts: ${world.keyFacts.join(" | ") || "none yet"}

STORY SO FAR:
${summary || "(the very first scene)"}

Use markdown. **Bold** names and ledger labels, *italics* for inner thought.`;
}


export const playTurn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => turnInputSchema.parse(d))
  .handler(async ({ data }) => {
    const { streamChatCompletion, GatewayError, PaymentRequiredError, RateLimitError } =
      await import("@lovable.dev/ai-gateway");

    const messages = [
      { role: "system" as const, content: systemPrompt(data.setup, data.summary, data.world) },
      ...data.recentMessages,
      { role: "user" as const, content: data.userMessage },
    ];

    try {
      const stream = await streamChatCompletion({ model: MODEL, messages });
      let narration = "";
      let refusal = "";
      let finishReason: string | null = null;

      for await (const event of stream) {
        if (!("choices" in event)) continue;
        for (const choice of event.choices) {
          narration += choice.delta.content ?? "";
          refusal += choice.delta.refusal ?? "";
          if (choice.finish_reason) finishReason = choice.finish_reason;
        }
      }

      const failure = getNarrationFailure(finishReason, narration, refusal);
      if (failure) throw new Error(failure);
      return { narration };
    } catch (error) {
      if (error instanceof RateLimitError) throw new Error("RATE_LIMIT");
      if (error instanceof PaymentRequiredError) throw new Error("PAYMENT_REQUIRED");
      if (error instanceof GatewayError) {
        console.error("Chronicler AI request failed", {
          code: error.code,
          httpStatus: error.httpStatus,
          outcome: error.outcome,
          ids: error.ids,
        });
        throw new Error("CHRONICLER_UNAVAILABLE");
      }
      throw error;
    }
  });

const worldUpdateTool = {
  type: "function" as const,
  function: {
    name: "update_world_state",
    description:
      "Update the canonical world state based on what has just happened in the campaign. Always provide the COMPLETE new state, not a delta.",
    parameters: {
      type: "object",
      properties: {
        currentDate: { type: "string", description: "In-world date, e.g. 'March 1812'" },
        location: { type: "string" },
        netWorth: { type: "string", description: "Best estimate of player's total net worth in the era's currency" },
        currency: { type: "string", description: "Primary currency, e.g. 'pounds sterling', 'gulden'" },
        assets: {
          type: "array",
          items: {
            type: "object",
            properties: { label: { type: "string" }, value: { type: "string" }, note: { type: "string" } },
            required: ["label", "value"],
          },
        },
        incomeStreams: {
          type: "array",
          items: {
            type: "object",
            properties: { label: { type: "string" }, value: { type: "string" }, note: { type: "string" } },
            required: ["label", "value"],
          },
        },
        liabilities: {
          type: "array",
          items: {
            type: "object",
            properties: { label: { type: "string" }, value: { type: "string" }, note: { type: "string" } },
            required: ["label", "value"],
          },
        },
        relationships: {
          type: "array",
          items: {
            type: "object",
            properties: { label: { type: "string" }, value: { type: "string" }, note: { type: "string" } },
            required: ["label", "value"],
          },
          description: "Key people, families, factions and the player's standing with them",
        },
        keyFacts: {
          type: "array",
          items: { type: "string" },
          description: "Durable facts the Chronicler must remember forever: oaths, secrets, enemies, plans-in-motion.",
        },
        newSummary: {
          type: "string",
          description:
            "Updated rolling chronicle summary covering the campaign up through these messages. Tight, chronological, 3-10 short paragraphs.",
        },
      },
      required: [
        "currentDate", "location", "netWorth", "currency",
        "assets", "incomeStreams", "liabilities", "relationships", "keyFacts", "newSummary",
      ],
      additionalProperties: false,
    },
  },
};

export const compressAndUpdate = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => summarizeInputSchema.parse(d))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("LOVABLE_API_KEY not configured");

    const transcript = data.messagesToCompress
      .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
      .join("\n\n");

    const sys = `You are the bookkeeper of an ongoing scene-by-scene quest game.

Player character: ${data.setup.persona}
Era: ${data.setup.era} — Setting: ${data.setup.setting}

You will be given:
1. The CURRENT canonical world state.
2. The PREVIOUS rolling summary of the campaign.
3. A batch of NEW transcript messages that have just occurred and must be folded in.

Your job: call update_world_state exactly once with the COMPLETE new world state and an updated rolling summary.

Rules:
- The new summary must preserve every meaningful event, name, deal, oath, debt, and unresolved thread from BOTH the previous summary and the new transcript.
- Update financial values precisely based on transactions narrated in the transcript.
- Move any short-lived noise out. Keep what matters for continuity.
- Add to keyFacts anything the Chronicler must never forget (secrets, vendettas, ongoing schemes).
- Never invent facts not present in the inputs.`;

    const user = `CURRENT WORLD STATE:
${JSON.stringify(data.world, null, 2)}

PREVIOUS SUMMARY:
${data.previousSummary || "(none yet)"}

NEW TRANSCRIPT TO FOLD IN:
${transcript}`;

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: sys },
          { role: "user", content: user },
        ],
        tools: [worldUpdateTool],
        tool_choice: { type: "function", function: { name: "update_world_state" } },
      }),
    });

    if (res.status === 429) throw new Error("RATE_LIMIT");
    if (res.status === 402) throw new Error("PAYMENT_REQUIRED");
    if (!res.ok) throw new Error(`AI gateway error: ${res.status}`);

    const json = await res.json();
    const call = json.choices?.[0]?.message?.tool_calls?.[0];
    if (!call?.function?.arguments) throw new Error("No tool call returned");
    const args = JSON.parse(call.function.arguments);

    const { newSummary, ...world } = args;
    return {
      world: {
        netWorth: world.netWorth ?? data.world.netWorth,
        currency: world.currency ?? data.world.currency,
        assets: world.assets ?? [],
        incomeStreams: world.incomeStreams ?? [],
        liabilities: world.liabilities ?? [],
        relationships: world.relationships ?? [],
        keyFacts: world.keyFacts ?? [],
        currentDate: world.currentDate ?? data.world.currentDate,
        location: world.location ?? data.world.location,
      },
      summary: newSummary as string,
    };
  });
