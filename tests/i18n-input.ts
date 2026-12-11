// Loads the translation resources of the repository for the validator (tests/i18n-check.ts). Kept apart from the
// pure checks, so that mutation tests can change any field of the loaded input without touching the files on disk.
import { existsSync, readFileSync } from "node:fs";
import { UI_GLOSSARY } from "../packages/contracts/src/ui-glossary.ts";
import { DYNAMIC_IN_SCOPE, UI_SCOPE, type TranslationInput } from "./i18n-check.ts";

export const SNAPSHOT_PATH = new URL("./fixtures/ui-zh-literals.json", import.meta.url);

export function loadTranslationInput(): TranslationInput {
  const root = new URL("../", import.meta.url);
  const read = (path: string) => readFileSync(new URL(path, root), "utf8");
  return {
    ruSource: read("packages/contracts/src/ui-ru.ts"),
    localesSource: read("packages/contracts/src/ui-locale.ts"),
    scopeSources: Object.fromEntries(UI_SCOPE.map((file) => [file, read(file)])),
    snapshot: existsSync(SNAPSHOT_PATH) ? JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) : [],
    dynamicAllowed: DYNAMIC_IN_SCOPE,
    glossary: UI_GLOSSARY,
  };
}
