// Translation resources for the interface. The English source string is the key: t("中文", "English") reads the
// Russian entry RU_UI["English"]; Chinese is the first argument itself. These are technical checks only: they prove
// that the resources are complete, well formed and consistent, not that the Russian is good. Linguistic approval is
// a separate gate (the last test here, and _bmad-output/ui-locale-architecture.md, "Translation validation").
// The rules live in tests/i18n-check.ts; tests/i18n-mutation.test.ts proves that they fail on broken copies.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import { RU_REVIEW_STATUS } from "../packages/contracts/src/ui-ru.ts";
import { DEFAULT_UI_LOCALE, UI_LOCALES, parseUiLocale } from "../packages/contracts/src/ui-locale.ts";
import { checkTranslations, chineseLiterals } from "./i18n-check.ts";
import { SNAPSHOT_PATH, loadTranslationInput } from "./i18n-input.ts";

test("the translation resources pass every validation rule", () => {
  const input = loadTranslationInput();
  if (process.env.UPDATE_I18N_SNAPSHOT === "1") {
    // Refreshing the Chinese snapshot is a deliberate, reviewed change: run it, then read the diff of the fixture.
    writeFileSync(SNAPSHOT_PATH, JSON.stringify(chineseLiterals(input.scopeSources), null, 2) + "\n");
    return;
  }
  const issues = checkTranslations(input);
  assert.deepEqual(issues.map((i) => `${i.rule}: ${i.detail}`), []);
});

test("only supported interface locales exist, and unknown values fall back to the English default", () => {
  assert.deepEqual([...UI_LOCALES], ["en", "ru", "zh"]);
  assert.equal(DEFAULT_UI_LOCALE, "en");
  for (const bad of ["fr", "", "RU", "ru-RU", null, undefined, 1, {}]) assert.equal(parseUiLocale(bad), "en");
  assert.equal(parseUiLocale("ru"), "ru");
  assert.equal(parseUiLocale("zh"), "zh");
});

// The Russian interface is not release-ready until a qualified human has reviewed it and the review is recorded in
// GitHub (see _bmad-output/ui-locale-architecture.md, "Translation validation"). A passing CI run is not evidence.
// This stays a visible todo, never a pass, until the status changes to "owner-approved".
test("Russian interface: linguistic review and owner approval (release gate)", {
  todo: RU_REVIEW_STATUS === "owner-approved" ? false : `status is "${RU_REVIEW_STATUS}"`,
}, () => {
  assert.equal(RU_REVIEW_STATUS, "owner-approved");
});
