import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { selectFemaleVoice, spokenText } from "./speech";

describe("female narration", () => {
  it("selects an English female voice rather than the default male voice", () => {
    const male = { name: "Microsoft David", lang: "en-US" };
    const female = { name: "Microsoft Zira", lang: "en-US" };
    assert.equal(selectFemaleVoice([male, female]), female);
  });
  it("does not substitute a male voice when a female voice is unavailable", () => {
    assert.equal(selectFemaleVoice([{ name: "Microsoft David", lang: "en-US" }]), undefined);
  });
  it("reads content rather than markdown punctuation", () => {
    assert.equal(spokenText("**Mira**: [Hello](https://example.org)"), "Mira: Hello");
  });
});