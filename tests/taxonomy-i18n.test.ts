import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CATEGORY_KEYS,
  CHANNEL_KEYS,
  categoryLabel,
  categoryLabelUi,
  channelLabel,
  channelLabelUi,
} from "../packages/contracts/src/taxonomy.ts";
import { CATEGORY_EN } from "../industry/english.ts";
import { RU_TAXONOMY } from "../packages/contracts/src/locales/ru-taxonomy.ts";

const CJK_RE = /[\u3400-\u9fff\uff00-\uffef\u3000-\u303f]/;

test("every category key has non-empty en, ru, zh labels and no CJK in en/ru", () => {
  for (const key of CATEGORY_KEYS) {
    const en = categoryLabelUi(key, "en", RU_TAXONOMY);
    const ru = categoryLabelUi(key, "ru", RU_TAXONOMY);
    const zh = categoryLabelUi(key, "zh", RU_TAXONOMY);
    assert.ok(en.length > 0, `en label missing for ${key}`);
    assert.ok(ru.length > 0, `ru label missing for ${key}`);
    assert.ok(zh.length > 0, `zh label missing for ${key}`);
    assert.ok(!CJK_RE.test(en), `en label for ${key} contains CJK: ${en}`);
    assert.ok(!CJK_RE.test(ru), `ru label for ${key} contains CJK: ${ru}`);
    assert.notEqual(ru, en, `ru label for ${key} fell back to English`);
  }
});

test("every channel key has non-empty en, ru, zh labels and no CJK in en/ru", () => {
  for (const key of CHANNEL_KEYS) {
    const en = channelLabelUi(key, "en", RU_TAXONOMY);
    const ru = channelLabelUi(key, "ru", RU_TAXONOMY);
    const zh = channelLabelUi(key, "zh", RU_TAXONOMY);
    assert.ok(en.length > 0, `en label missing for ${key}`);
    assert.ok(ru.length > 0, `ru label missing for ${key}`);
    assert.ok(zh.length > 0, `zh label missing for ${key}`);
    assert.ok(!CJK_RE.test(en), `en label for ${key} contains CJK: ${en}`);
    assert.ok(!CJK_RE.test(ru), `ru label for ${key} contains CJK: ${ru}`);
  }
});

test("content-language accessors remain unchanged for API/RSS outputs", () => {
  assert.equal(categoryLabel("ai-models", "en"), CATEGORY_EN["ai-models"].label);
  assert.equal(channelLabel("firstParty", "en"), "Official");
  assert.equal(channelLabel("firstParty", "zh"), "一手");
});
