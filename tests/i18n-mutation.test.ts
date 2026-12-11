// Mutation tests for the translation validator: each test breaks a copy of the real resources in one specific way and
// asserts that the validator reports the rule for that defect. The baseline must be clean, or the mutations prove nothing.
// Each mutation must change the text (asserted), so no test passes by changing nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkTranslations } from "./i18n-check.ts";
import { loadTranslationInput } from "./i18n-input.ts";

const CLOSE_LINE = '  "Close": "Закрыть",\n';
const LOCALES = '["en", "ru", "zh"]';

function replaceIn(input: ReturnType<typeof loadTranslationInput>, field: "ruSource" | "localesSource", from: string, to: string) {
  const text = input[field];
  assert.equal(text.split(from).length - 1, 1, `"${from}" must occur exactly once in ${field}`);
  input[field] = text.replace(from, to);
  return { before: text, after: input[field] };
}

test("baseline: the real resources have no issues", () => {
  assert.deepEqual(checkTranslations(loadTranslationInput()), []);
});

test("mutation 1: a required Russian key is removed", () => {
  const input = loadTranslationInput();
  const { before, after } = replaceIn(input, "ruSource", CLOSE_LINE, "");
  assert.ok(checkTranslations({ ...input, ruSource: after }).some((i) => i.rule === "missing-translation" && i.detail.includes('"Close"')));
  assert.notEqual(before, after);
});

test("mutation 2: a stale key is added", () => {
  const input = loadTranslationInput();
  const { after } = replaceIn(input, "ruSource", CLOSE_LINE, CLOSE_LINE + '  "Obsolete label": "Устаревшая подпись",\n');
  assert.ok(checkTranslations({ ...input, ruSource: after }).some((i) => i.rule === "stale-key" && i.detail.includes("Obsolete label")));
});

test("mutation 3: a duplicate key is introduced", () => {
  const input = loadTranslationInput();
  const { after } = replaceIn(input, "ruSource", CLOSE_LINE, CLOSE_LINE + CLOSE_LINE);
  assert.ok(checkTranslations({ ...input, ruSource: after }).some((i) => i.rule === "duplicate-key" && i.detail.includes('"Close"')));
});

test("mutation 4: an invalid locale is introduced", () => {
  const input = loadTranslationInput();
  const { after } = replaceIn(input, "localesSource", LOCALES, '["en", "ru", "zh", "fr"]');
  assert.ok(checkTranslations({ ...input, localesSource: after }).some((i) => i.rule === "invalid-locale"));
});

// The dictionary has no key with a placeholder today, so the placeholder rule is exercised by adding one to an
// existing value: the English key has none, the Russian value gains {n}, and the validator must refuse the mismatch.
test("mutation 5: an interpolation placeholder is added to a Russian value", () => {
  const input = loadTranslationInput();
  const { after } = replaceIn(input, "ruSource", '"Close": "Закрыть"', '"Close": "Закрыть {n}"');
  assert.ok(checkTranslations({ ...input, ruSource: after }).some((i) => i.rule === "placeholder-mismatch" && i.detail.includes('"Close"')));
});

// The validator compares the set of Chinese literals, not their count: the literal must disappear from the whole
// translated scope to count as removed (it appears in both Sheet.tsx and Lightbox.tsx today).
test("mutation 6: an existing Chinese literal is removed from the translated scope", () => {
  const input = loadTranslationInput();
  const from = 't("关闭", "Close")';
  const files = Object.keys(input.scopeSources).filter((f) => input.scopeSources[f]!.includes(from));
  assert.ok(files.length > 0);
  input.scopeSources = { ...input.scopeSources };
  for (const f of files) input.scopeSources[f] = input.scopeSources[f]!.replaceAll(from, 't("Close", "Close")');
  assert.ok(checkTranslations(input).some((i) => i.rule === "chinese-removed" && i.detail.includes("关闭")));
});
