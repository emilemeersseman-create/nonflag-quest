import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { contentForAI, earlierPictureNotes, picturesToDescribe } from "./picture-notes";
import type { ChatMessage, Picture } from "./types";

const pic = (n: string, description?: string) => ({ path: n, name: n, description }) as Picture;
const msg = (content: string, pictures?: Picture[]): ChatMessage => ({ id: content, role: "user", content, ts: 0, pictures });

describe("picture notes", () => {
  it("adds what a picture showed to the message text", () => {
    assert.equal(contentForAI(msg("hello")), "hello");
    assert.match(contentForAI(msg("I want to live here", [pic("a", "a brick loft")])), /live here[\s\S]*a brick loft/);
    assert.match(contentForAI(msg("", [pic("a", "a brick loft")])), /I show a picture[\s\S]*a brick loft/);
  });
  it("keeps notes only for pictures whose message is no longer sent", () => {
    const messages = [msg("home", [pic("a", "a brick loft")]), msg("x"), msg("car", [pic("b", "a red car")])];
    const notes = earlierPictureNotes(messages, 2, [pic("s", "a harbour")]);
    assert.equal(notes.length, 2);
    assert.match(notes[0], /harbour/);
    assert.match(notes[1], /home.*brick loft/);
  });
  it("describes every new picture and a few older ones", () => {
    const older = Array.from({ length: 9 }, (_, i) => pic(`o${i}`));
    const fresh = [pic("n1"), pic("n2")];
    const todo = picturesToDescribe([...older, pic("done", "x"), ...fresh], fresh);
    assert.deepEqual(todo.map((p) => p.name), ["o5", "o6", "o7", "o8", "n1", "n2"]);
  });
});
