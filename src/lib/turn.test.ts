import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendPendingAction, getNarrationFailure } from "./turn";
import type { ChatMessage } from "./types";

function message(role: ChatMessage["role"], content: string): ChatMessage {
  return { id: crypto.randomUUID(), role, content, ts: Date.now() };
}

describe("campaign turns", () => {
  it("recognizes a content-filtered response instead of calling it a stale build", () => {
    assert.equal(getNarrationFailure("content_filter", "", ""), "CONTENT_FILTER");
    assert.equal(getNarrationFailure("stop", "", "I cannot continue."), "CONTENT_FILTER");
  });

  it("accepts a completed narration", () => {
    assert.equal(getNarrationFailure("stop", "The door creaks open.", ""), null);
  });

  it("replaces an unanswered action when it is sent again", () => {
    const first = message("user", "Open the door");
    const retry = message("user", "Open the door");
    const result = appendPendingAction([first], retry);
    assert.deepEqual(result, [retry]);
  });

  it("does not replace an action that already received narration", () => {
    const action = message("user", "Open the door");
    const narration = message("assistant", "The door opens.");
    const next = message("user", "Open the door");
    assert.deepEqual(appendPendingAction([action, narration], next), [action, narration, next]);
  });
});
