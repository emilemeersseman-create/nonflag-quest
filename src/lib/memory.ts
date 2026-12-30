import type { Campaign } from "./types";

/** Messages kept word for word when older ones are folded into the summary. */
export const KEEP_RECENT = 12;
/** Fold older messages into the summary once this many are not summarized. A conversation counts half. */
export const COMPRESS_TRIGGER = 20;

/**
 * Every message the summary does not cover yet. The AI must see all of them:
 * any message left out here would be missing from both the summary and the chat.
 */
export function unsummarizedMessages(c: Pick<Campaign, "messages" | "summarizedThrough">) {
  return c.messages.slice(c.summarizedThrough + 1);
}

/** Older messages read per call when filling in cards for an existing campaign. */
export const FILL_BATCH = 150;

/**
 * The next messages to read for character cards: those already folded into the
 * summary before cards existed. Null once the cards have caught up.
 */
export function nextCardBatch(c: Pick<Campaign, "messages" | "summarizedThrough" | "charactersThrough">) {
  const from = (c.charactersThrough ?? -1) + 1;
  if (from > c.summarizedThrough) return null;
  const through = Math.min(from + FILL_BATCH - 1, c.summarizedThrough);
  return { messages: c.messages.slice(from, through + 1), through };
}
