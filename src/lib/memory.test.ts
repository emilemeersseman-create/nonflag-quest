import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { COMPRESS_TRIGGER, KEEP_RECENT, unsummarizedMessages } from "./memory";
import type { ChatMessage } from "./types";

const message = (i: number): ChatMessage => ({
  id: String(i),
  role: i % 2 ? "user" : "assistant",
  content: `message ${i}`,
  ts: i,
});

describe("campaign memory", () => {
  it("sends every message the summary does not cover, throughout a long campaign", () => {
    const messages = [message(0)];
    let summarizedThrough = -1;
    for (let turn = 1; turn <= 60; turn++) {
      messages.push(message(messages.length));
      const sent = unsummarizedMessages({ messages, summarizedThrough });
      assert.equal(sent[0].ts, summarizedThrough + 1);
      assert.equal(sent.at(-1), messages.at(-1));
      assert.equal(sent.length, messages.length - (summarizedThrough + 1));
      // At most the trigger's worth of history, plus the player's new action.
      assert.ok(sent.length <= COMPRESS_TRIGGER + 1);
      messages.push(message(messages.length));
      if (messages.length - (summarizedThrough + 1) > COMPRESS_TRIGGER) {
        summarizedThrough = messages.length - KEEP_RECENT - 1;
      }
    }
    assert.ok(summarizedThrough > 0);
  });
});
