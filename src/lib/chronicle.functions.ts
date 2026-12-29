import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { describeCharacters, mergePeople, namedIn, readUpdates, sceneCharacters } from "./characters";
import {
  dealingsForRecord,
  dealingsForStory,
  dealingsList,
  dealingsRules,
  dealingsTool,
  mergeLeverage,
  mergeMatters,
} from "./dealings";
import { GATEWAY_URL, STORY_MODEL, logUsage, withLowEffort, withTurnNotes } from "./gateway";
import { openBoxesRule, pastSection, withOpenBoxes } from "./setup-text";
import { forget } from "./edits";
import { namingNote } from "./names";
import { playerWord, splitAnswer, withOocReminder } from "./ooc";
import { FEELINGS_RULE, NATURE_FIELD, REACTION_REMINDER, REACTION_RULES, STANDING_FIELD } from "./reactions";
import { PRESENT_FORMAT, WITNESS_RULES, sceneFor } from "./witnesses";
import { SPEAKER_FORMAT } from "./speakers";
import { paint } from "./painter";

const ledgerEntrySchema = z.object({
  label: z.string(),
  value: z.string(),
  note: z.string().optional(),
});

const characterSchema = z.object({
  name: z.string(),
  aliases: z.array(z.string()),
  who: z.string(),
  look: z.string(),
  nature: z.string().optional(),
  wants: z.string(),
  standing: z.string(),
  history: z.array(z.string()),
  knows: z.array(z.string()),
  lastSeen: z.string(),
  family: z.string().optional(),
  born: z.string().optional(),
  died: z.string().optional(),
});

const matterSchema = z.object({
  id: z.string(),
  what: z.string(),
  who: z.string(),
  due: z.string(),
  outcome: z.string().optional(),
});

const leverageSchema = z.object({
  id: z.string(),
  kind: z.enum(["secret", "own", "favour"]),
  person: z.string(),
  what: z.string(),
  knownBy: z.array(z.string()),
  outcome: z.string().optional(),
});

const worldSchema = z.object({
  netWorth: z.string(),
  currency: z.string(),
  assets: z.array(ledgerEntrySchema),
  incomeStreams: z.array(ledgerEntrySchema),
  liabilities: z.array(ledgerEntrySchema),
  characters: z.array(characterSchema).default([]),
  matters: z.array(matterSchema).default([]),
  leverage: z.array(leverageSchema).default([]),
  relationships: z.array(ledgerEntrySchema),
  keyFacts: z.array(z.string()),
  currentDate: z.string(),
  location: z.string(),
});

const messageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
});

const setupSchema = z
  .object({
    persona: z.string(),
    era: z.string(),
    setting: z.string(),
    tone: z.string(),
    pace: z.enum(["glacial", "grounded", "brisk", "legendary"]).default("grounded"),
    /** What happened in the world this campaign continues in. */
    past: z.string().optional(),
  })
  .transform(withOpenBoxes);

const imageSchema = z.string().startsWith("data:image/").max(3_000_000);

/** What the player decided outside the story. */
const playerWordSchema = {
  rulings: z.array(z.string()).default([]),
  corrections: z.array(z.string()).default([]),
};

const turnInputSchema = z.object({
  setup: setupSchema,
  summary: z.string(),
  world: worldSchema,
  recentMessages: z.array(messageSchema), // already trimmed by client
  userMessage: z.string(),
  /** Who witnessed the latest scene. Missing when unknown. */
  present: z.array(z.string()).optional(),
  /** Pictures attached to this action, as data URLs. */
  images: z.array(imageSchema).max(6).default([]),
  /** What earlier pictures showed. */
  pictureNotes: z.array(z.string()).default([]),
  ...playerWordSchema,
});

const summarizeInputSchema = z.object({
  setup: setupSchema,
  previousSummary: z.string(),
  world: worldSchema,
  messagesToCompress: z.array(messageSchema),
  ...playerWordSchema,
});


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

function systemPrompt(
  setup: z.infer<typeof setupSchema>,
  summary: string,
  world: z.infer<typeof worldSchema>,
  pictureNotes: string[],
) {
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
- Never write actions or dialogue for the player character; only react to what they typed. The three suggestions at the very end are the only exception.

AFTER THE SCENE, EVERY REPLY HAS THIS EXACT LEDGER BLOCK (markdown, after a --- horizontal rule). Each entry MUST be its own markdown list item on its own line — never run them together on one line:

---
- **Location**: <where they are right now>
- **Time**: <time of day / short in-scene clock>
- **Funds**: <exact amount with currency symbol>
- **Stress**: <Low / Medium / High>
- **Inventory**: <comma-separated items>
- **Reputation**: <short label with a level, e.g. Street Cred (Medium)>

The ledger is mandatory in EVERY reply, including the first one. Exactly six lines, each starting with "- ". Keep the values continuous with the previous ledger — only change what the scene changed.

THEN END EVERY REPLY WITH EXACTLY THREE SUGGESTIONS, after another --- horizontal rule, even if earlier replies had none:

---
**What will you do?**
- <first suggestion>
- <second suggestion>
- <third suggestion>

The app turns these three lines into buttons that fill the player's text box, so write each one as the player's own message: first person, ready to send, at most 25 words, plain text without bold. Make them clearly different from each other, fitting this exact moment and what the player character knows. Mix things to do with things to say, and put spoken words in quotation marks. When a long stretch must pass, one of them is the "Continue to <next moment>" option.

${SPEAKER_FORMAT}

${PRESENT_FORMAT}

Use markdown. **Bold** names and ledger labels, *italics* for inner thought.

CHARACTERS:
Each card is what is true about that person. Keep their look, way of speaking, nature, wants and shared history consistent with it. People act only on what they could know: a secret on one card is unknown to others, and the player may not know it either, so never state it outright.
The cards of the people in the current scene come with the newest message.

${REACTION_RULES}

${WITNESS_RULES}

PICTURES FROM THE PLAYER:
The player may attach pictures to show what they mean, such as a building they want to live in. Look at them closely and treat what they show as how that thing looks in this world. Their words say what the picture is for. Work its visible details into the scene, and never contradict them later. Fit it to the era where needed.

THE NEWEST MESSAGE starts with notes from the app: cards of the people in the scene, open matters, secrets and favours, and the player's word, which outranks everything here. They are for you alone. The player's own message follows them.

${pastSection(setup.past)}CANONICAL STATE (treat as truth; it can lag behind, so where the latest messages show something newer, the messages win):
- Time: ${world.currentDate || "(establish now)"}
- Location: ${world.location || "(establish now)"}
- Funds / net worth: ${world.netWorth || "Unknown"} ${world.currency ? `(${world.currency})` : ""}
- Assets / inventory: ${world.assets.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- Income: ${world.incomeStreams.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- Debts: ${world.liabilities.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- Families, factions and groups: ${world.relationships.map((a) => `${a.label}: ${a.value}`).join("; ") || "none recorded"}
- Key facts: ${world.keyFacts.join(" | ") || "none yet"}

PICTURES SHOWN EARLIER:
${pictureNotes.map((n) => `- ${n}`).join("\n") || "(none)"}

STORY SO FAR:
${summary || "(the very first scene)"}`;
}


/** What changes from turn to turn. It goes with the newest message, so the prompt above can be cached. */
function turnNotes(data: z.infer<typeof turnInputSchema>): string {
  const { world } = data;
  const scene = sceneFor(world.characters, data.present, data.userMessage);
  return [
    `CHARACTERS:\n${sceneCharacters(world.characters, data.recentMessages, data.userMessage, scene && [...scene.present, ...scene.named])}`,
    dealingsForStory(world.matters, world.leverage, scene),
    REACTION_REMINDER,
    namingNote(),
    playerWord(data.rulings, data.corrections),
    "END YOUR REPLY as the format says, also where earlier replies here lack a part: the six-line ledger, the three suggestions, and the Present line. In the scene, every spoken line has its [[name|w]] or [[name|m]] mark right before the quotation mark.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const playTurn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => turnInputSchema.parse(d))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("LOVABLE_API_KEY not configured");

    const action = withTurnNotes(turnNotes(data), withOocReminder(data.userMessage));
    const messages = [
      { role: "system", content: systemPrompt(data.setup, data.summary, data.world, data.pictureNotes) },
      ...data.recentMessages,
      {
        role: "user",
        content: data.images.length
          ? [
              { type: "text", text: action },
              ...data.images.map((url) => ({ type: "image_url", image_url: { url } })),
            ]
          : action,
      },
    ];

    const res = await withLowEffort((extra) =>
      fetch(GATEWAY_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: STORY_MODEL, messages, stream: false, ...extra }),
      }),
    );

    if (res.status === 429) throw new Error("RATE_LIMIT");
    if (res.status === 402) throw new Error("PAYMENT_REQUIRED");
    if (!res.ok) throw new Error(`AI gateway error: ${res.status}`);

    const raw = await res.text();
    let json: any;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new Error("STALE_BUILD");
    }
    logUsage("story", json);
    const narration: string = json.choices?.[0]?.message?.content ?? "";
    if (!narration.trim() || /FORCE_RELOAD|^\s*<(!doctype|html)/i.test(narration)) {
      throw new Error("STALE_BUILD");
    }
    return { narration };
  });

const characterUpdates = {
  type: "array",
  description:
    "Changes to character cards: ONLY people who are new, about whom something changed, or who appear in this transcript and have no nature on their card yet. Leave out everyone else, and leave out every field that did not change. Never make a card for the character the player currently plays.",
  items: {
    type: "object",
    properties: {
      name: {
        type: "string",
        description:
          "For someone who has a card, the name exactly as on the card. For someone new, their fullest known name, made distinct if another card has the same name.",
      },
      newName: { type: "string", description: "Only when a fuller or different true name for an existing card was learned" },
      aliases: { type: "array", items: { type: "string" }, description: "New nicknames or titles the story uses for them" },
      who: { type: "string", description: "Role or occupation and place in the story, one short sentence" },
      look: { type: "string", description: "Appearance, manner and way of speaking, one or two short sentences" },
      nature: { type: "string", description: NATURE_FIELD },
      wants: { type: "string", description: "What they are after now" },
      standing: { type: "string", description: STANDING_FIELD },
      history: {
        type: "array",
        items: { type: "string" },
        description: "NEW moments only, each one short sentence: deals, promises, favours, betrayals, turning points",
      },
      knows: {
        type: "array",
        items: { type: "string" },
        description: "NEW important things only that they learned or keep secret, each one short sentence",
      },
      lastSeen: { type: "string", description: "Where and when the player last saw them" },
      family: { type: "string", description: "Complete list of known family ties, e.g. 'son of Marta Vogel, married to Lena'" },
      born: { type: "string", description: "Birth year or age with date, only if stated" },
      died: { type: "string", description: "When and how they died, only if they did" },
    },
    required: ["name"],
  },
} as const;

const fillCharactersTool = {
  type: "function" as const,
  function: {
    name: "update_characters",
    description: "Add to the character cards from a part of the story.",
    parameters: {
      type: "object",
      properties: { characters: characterUpdates },
      required: ["characters"],
      additionalProperties: false,
    },
  },
};

const worldUpdateTool = {
  type: "function" as const,
  function: {
    name: "update_world_state",
    description:
      "Update the canonical world state based on what has just happened in the campaign. Give the complete current money, asset and debt lists. For characters, matters, leverage, relationships and newKeyFacts, give ONLY what is new or changed; everything else is kept automatically.",
    parameters: {
      type: "object",
      properties: {
        currentDate: { type: "string", description: "In-world date, as exact as the story allows and with the day where known, because due dates are compared with it" },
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
        characters: characterUpdates,
        ...dealingsTool,
        relationships: {
          type: "array",
          items: {
            type: "object",
            properties: { label: { type: "string" }, value: { type: "string" }, note: { type: "string" } },
            required: ["label", "value"],
          },
          description: "ONLY families, factions and other groups that are new or whose standing with the player changed. People go in characters.",
        },
        newKeyFacts: {
          type: "array",
          items: { type: "string" },
          description: "ONLY facts that are new in this transcript and must be remembered forever: lasting truths, sworn enemies, lifelong oaths. Matters and leverage have their own lists. Past facts are kept automatically. If one is no longer true, add a line saying so.",
        },
        forget: {
          type: "array",
          items: { type: "string" },
          description:
            "Only when a ruling of the player removes something from the story: the exact card names, exact relationship labels, exact key facts, and matter or leverage ids to delete. Usually empty.",
        },
        newSummary: {
          type: "string",
          description:
            "Updated rolling chronicle summary covering the campaign up through these messages. Tight, chronological, 3-10 short paragraphs.",
        },
      },
      required: [
        "currentDate", "location", "netWorth", "currency",
        "assets", "incomeStreams", "liabilities", "characters", "matters", "leverage", "relationships", "newKeyFacts", "newSummary",
      ],
      additionalProperties: false,
    },
  },
};

/** Relationship lines from the AI, skipping anything malformed. */
function readLines(raw: unknown): z.infer<typeof ledgerEntrySchema>[] {
  return Array.isArray(raw) ? raw.filter((r) => ledgerEntrySchema.safeParse(r).success) : [];
}

/** Lines to add to a list that is only ever added to. */
function appendNew(old: string[], added: unknown): string[] {
  const lines = Array.isArray(added) ? added.filter((s): s is string => typeof s === "string" && !!s.trim()) : [];
  return [...old, ...lines.filter((s) => !old.includes(s))];
}

/** Put a picture into words once, so later turns know it without resending it. */
export const describePicture = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ image: imageSchema }).parse(d))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("LOVABLE_API_KEY not configured");

    const res = await withLowEffort((extra) => fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: STORY_MODEL,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Describe this picture for a storyteller who cannot see it. In at most 90 words of plain text, state only what is visible: what it is, style, materials, colours, size, surroundings, distinctive details and any readable text. No introduction.",
              },
              { type: "image_url", image_url: { url: data.image } },
            ],
          },
        ],
        ...extra,
      }),
    }));
    if (!res.ok) throw new Error(`AI gateway error: ${res.status}`);

    const json = await res.json();
    logUsage("picture", json);
    const description = String(json.choices?.[0]?.message?.content ?? "").trim();
    if (!description) throw new Error("No description returned");
    return { description };
  });

/** Fill in cards for a campaign played before cards existed, from its saved messages. */
export const fillCharacters = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        setup: setupSchema,
        characters: z.array(characterSchema),
        relationships: z.array(ledgerEntrySchema),
        messages: z.array(messageSchema),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("LOVABLE_API_KEY not configured");

    const transcript = data.messages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: STORY_MODEL,
        messages: [
          {
            role: "system",
            content: `You keep the character cards of a long roleplay campaign. Read this part of the story, which follows what the cards already say, and call update_characters once. Cover every named character who matters or could return, and skip passers-by. Never invent anything.
${FEELINGS_RULE}

The player's character at the start: ${data.setup.persona}
Era: ${data.setup.era}. Setting: ${data.setup.setting}`,
          },
          {
            role: "user",
            content: `CARDS SO FAR:
${describeCharacters(data.characters, namedIn(data.characters, transcript), Infinity)}

KNOWN RELATIONSHIPS:
${data.relationships.map((r) => `- ${r.label}: ${r.value}`).join("\n") || "(none)"}

STORY:
${transcript}`,
          },
        ],
        tools: [fillCharactersTool],
        tool_choice: { type: "function", function: { name: "update_characters" } },
      }),
    });

    if (res.status === 429) throw new Error("RATE_LIMIT");
    if (res.status === 402) throw new Error("PAYMENT_REQUIRED");
    if (!res.ok) throw new Error(`AI gateway error: ${res.status}`);

    const json = await res.json();
    logUsage("older cards", json);
    let raw: unknown;
    try {
      raw = JSON.parse(json.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments).characters;
    } catch {
      // The AI answered but not usably, for example because it declined. Trying the same part again would not help.
      console.error("no character cards returned for a part of the story");
    }
    return mergePeople(data, readUpdates(raw));
  });

const CONTINUED_RULE = `- This campaign goes on in the world of an earlier one, and the player now plays the character named above. Never make a card for that character. In key facts, cards and entries from before, "you" is the earlier main character. What happened in the earlier campaign is kept elsewhere: leave it out of the new summary.
`;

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

Your job: call update_world_state exactly once with the updated world state and rolling summary.

Rules:
- The new summary must preserve every meaningful event, name, deal, oath, debt, and unresolved thread from BOTH the previous summary and the new transcript.
- Update financial values precisely based on transactions narrated in the transcript.
- Move any short-lived noise out. Keep what matters for continuity.
- Characters, matters, leverage, relationships and key facts are stored by the app. Return ONLY what is new or changed; never repeat what is already recorded.
- Make or update a card for every named character who matters or could return. Record what makes them recognisable, and every promise, debt and turning point between them and the player.
- Add to newKeyFacts anything the Chronicler must never forget (vendettas, lasting truths).
${FEELINGS_RULE}
- "(OOC: ...)" in a player message is an instruction from outside the story, never an event. Do not record it as something that happened; make the record match it.
- The player's rulings and corrections outrank the transcript, the current state and the previous summary. Where they differ, record the player's version, and leave out of the new summary what a ruling removed from the story.
${dealingsRules(data.world.matters, data.world.leverage, data.setup.past ? "" : data.previousSummary)}
${openBoxesRule(data.setup)}${data.setup.past ? CONTINUED_RULE : ""}- Never invent facts not present in the inputs.`;

    const user = `CURRENT WORLD STATE:
${JSON.stringify({ ...data.world, characters: undefined, matters: undefined, leverage: undefined })}

CHARACTER CARDS (full for people named in the new transcript):
${describeCharacters(data.world.characters, namedIn(data.world.characters, transcript), Infinity)}

${dealingsForRecord(data.world.matters, data.world.leverage)}

PREVIOUS SUMMARY:
${data.previousSummary || "(none yet)"}

PLAYER'S RULINGS, oldest first:
${data.rulings.map((r) => `- ${r}`).join("\n") || "(none)"}

PLAYER'S CORRECTIONS TO THE RECORD (already in the current world state; the transcript may still show the wrong version):
${data.corrections.map((c) => `- ${c}`).join("\n") || "(none)"}

NEW TRANSCRIPT TO FOLD IN:
${transcript}`;

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: STORY_MODEL,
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
    logUsage("bookkeeper", json);
    const call = json.choices?.[0]?.message?.tool_calls?.[0];
    if (!call?.function?.arguments) throw new Error("No tool call returned");
    const args = JSON.parse(call.function.arguments);

    const { newSummary, ...world } = args;
    const people = mergePeople(data.world, readUpdates(world.characters), readLines(world.relationships));
    const updated = {
      netWorth: world.netWorth ?? data.world.netWorth,
      currency: world.currency ?? data.world.currency,
      assets: world.assets ?? data.world.assets,
      incomeStreams: world.incomeStreams ?? data.world.incomeStreams,
      liabilities: world.liabilities ?? data.world.liabilities,
      ...people,
      matters: mergeMatters(data.world.matters, world.matters),
      leverage: mergeLeverage(data.world.leverage, world.leverage, people.characters),
      keyFacts: appendNew(data.world.keyFacts, world.newKeyFacts),
      currentDate: world.currentDate ?? data.world.currentDate,
      location: world.location ?? data.world.location,
    };
    return {
      // Without a ruling, nothing on record can be removed by the AI.
      world: data.rulings.length ? forget(updated, args.forget) : updated,
      summary: typeof newSummary === "string" && newSummary ? newSummary : data.previousSummary,
    };
  });

const askInputSchema = z.object({
  setup: setupSchema,
  summary: z.string(),
  world: worldSchema,
  recentMessages: z.array(messageSchema),
  /** Earlier questions and answers, so a follow-up question makes sense. */
  earlier: z.array(z.object({ question: z.string(), answer: z.string() })),
  question: z.string(),
  ...playerWordSchema,
});

/** Answer a question outside the story. Nothing in the campaign changes. */
export const askOutside = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => askInputSchema.parse(d))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("LOVABLE_API_KEY not configured");

    const { world } = data;
    const scene = data.recentMessages.map((m) => m.content).join("\n");
    const sys = `You advise the player of a long roleplay campaign. The player asks you something OUTSIDE the story: no time passes and no character hears it. You are a well-read expert on the campaign's time and place, and you know its record.

Player character: ${data.setup.persona}
Era: ${data.setup.era}. Setting: ${data.setup.setting}
Now: ${world.currentDate || "unknown date"}, ${world.location || "unknown place"}. Currency on record: ${world.currency || "none"}. Net worth on record: ${world.netWorth}.

RULES:
- Answer the question itself, directly and factually, in at most 150 words. Do not continue the story and do not speak as a character.
- Keep real history apart from what this campaign made up. Say so when you are not sure of a fact.
- If the campaign's record is wrong about the matter, say what is wrong and what it should be.
- Do not give away secrets that the player character does not know, unless the player asks for them.
- After the answer, on a new last line, write "STORY NOTE:" and one or two sentences that tell the storyteller what is true from now on, so the player can add it to the story. Write it as a plain instruction or fact that makes sense on its own. If there is nothing to add, write "STORY NOTE: none".

${pastSection(data.setup.past)}PLAYER'S RULINGS SO FAR:
${data.rulings.map((r) => `- ${r}`).join("\n") || "(none)"}

KEY FACTS:
${world.keyFacts.map((f) => `- ${f}`).join("\n") || "(none)"}

OPEN MATTERS, AND SECRETS AND FAVOURS THE PLAYER HOLDS:
${dealingsList(world.matters, world.leverage)}

CHARACTERS:
${sceneCharacters(world.characters, data.recentMessages, data.question)}

STORY SO FAR:
${data.summary || "(just begun)"}

LATEST SCENE:
${scene || "(none)"}`;

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: STORY_MODEL,
        messages: [
          { role: "system", content: sys },
          ...data.earlier.flatMap((e) => [
            { role: "user", content: e.question },
            { role: "assistant", content: e.answer },
          ]),
          { role: "user", content: data.question },
        ],
      }),
    });

    if (res.status === 429) throw new Error("RATE_LIMIT");
    if (res.status === 402) throw new Error("PAYMENT_REQUIRED");
    if (!res.ok) throw new Error(`AI gateway error: ${res.status}`);

    const json = await res.json();
    logUsage("ask", json);
    const reply = splitAnswer(String(json.choices?.[0]?.message?.content ?? ""));
    if (!reply.answer) throw new Error("No answer came back. Please ask again.");
    return reply;
  });

/** Paint a scene. Costs credits, so it only ever runs when the player asks for it. */
export const paintScene = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z
      .object({
        scene: z.string().min(1),
        faces: z
          .array(z.object({ name: z.string().max(200), image: z.string().startsWith("data:image/").max(1_000_000) }))
          .max(4)
          .default([]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("LOVABLE_API_KEY not configured");
    return paint(data.scene, key, data.faces);
  });
