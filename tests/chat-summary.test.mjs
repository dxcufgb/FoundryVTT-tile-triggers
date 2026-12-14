// Unit tests for the "Chat message" action's summary (scripts/actions.js): plain text, not HTML, because the editor
// escapes it once when it shows it. DOMParser is stubbed (Node has none) with a parser that keeps only the text.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.foundry = { utils: { deepClone: v => structuredClone(v), randomID: () => "r", escapeHTML: s => s } };
globalThis.game = {
  settings: { get: () => true }, user: { isGM: true, id: "gm" }, users: [], socket: { emit() {}, on() {} },
  i18n: { localize: k => k, format: k => k }, modules: new Map()
};
globalThis.ui = { notifications: { warn() {}, info() {} } };
globalThis.Hooks = { on() {}, once() {}, callAll() {} };

let parsed = [];
globalThis.DOMParser = class {
  parseFromString(s, type) {
    parsed.push(type);
    let text = "", inTag = false;
    for (const ch of s) {
      if (ch === "<") inTag = true;
      else if (ch === ">" && inTag) inTag = false;
      else if (!inTag) text += ch;
    }
    return { body: { textContent: text.replaceAll("&amp;", "&") } };
  }
};

const { ACTIONS } = await import("../scripts/actions.js");
const summary = content => ACTIONS.chat.summary({ who: "gm", content });

test("the summary is the message's text: tags dropped by the parser, entities decoded, not escaped again", () => {
  parsed = [];
  assert.equal(summary("<p><b>Tom &amp; Jerry</b>\n  arrive</p>"), "DXTT.Option.WhisperGM: Tom & Jerry arrive");
  assert.deepEqual(parsed, ["text/html"]);
});

test("the summary keeps the first 40 characters of the text, not of the HTML", () => {
  const text = summary(`<span class="x">${"a".repeat(60)}</span>`).split(": ")[1];
  assert.equal(text, "a".repeat(40));
});

test("the 40 characters are counted by code point, so a character outside the BMP is never cut in half", () => {
  const text = summary(`${"a".repeat(38)}&amp;\u{1F409}x`).split(": ")[1];
  assert.equal(text, `${"a".repeat(38)}&\u{1F409}`);
});

test("an empty or missing message gives an empty text", () => {
  assert.equal(summary(undefined), "DXTT.Option.WhisperGM: ");
  assert.equal(summary(""), "DXTT.Option.WhisperGM: ");
});
