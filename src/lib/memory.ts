import type { Campaign } from "./types";

/** Messages kept word for word when older ones are folded into the summary. */
export const KEEP_RECENT = 12;
/** Fold older messages into the summary once this many are not summarized. */
export const COMPRESS_TRIGGER = 20;

/**
 * Every message the summary does not cover yet. The AI must see all of them:
 * any message left out here would be missing from both the summary and the chat.
 */
export function unsummarizedMessages(c: Pick<Campaign, "messages" | "summarizedThrough">) {
  return c.messages.slice(c.summarizedThrough + 1);
}
