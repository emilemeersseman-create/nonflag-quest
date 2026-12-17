import type { ChatMessage } from "./types";

/** A trailing user message is an unanswered action, so retrying replaces it. */
export function appendPendingAction(messages: ChatMessage[], action: ChatMessage): ChatMessage[] {
  const previous = messages[messages.length - 1];
  const priorMessages = previous?.role === "user" ? messages.slice(0, -1) : messages;
  return [...priorMessages, action];
}

export function getNarrationFailure(
  finishReason: string | null,
  narration: string,
  refusal: string,
): "CONTENT_FILTER" | "EMPTY_RESPONSE" | null {
  if (finishReason === "content_filter" || refusal.trim()) return "CONTENT_FILTER";
  if (!narration.trim()) return "EMPTY_RESPONSE";
  return null;
}
