import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb } from "@aihot/backend/db";
import { COUNTRY_SEED, getCountryDossier, listCountriesSummary, syncCountryArticleTags } from "../backend/countries.ts";

after(async () => {
  await closeDb();
});

test("country-intelligence: seeds countries, syncs tags, and serves country dossier", async () => {
  await syncCountryArticleTags(50);
  const summary = await listCountriesSummary();
  assert.equal(summary.countries.length, COUNTRY_SEED.length);

  const us = await getCountryDossier("US");
  assert.ok(us);
  assert.equal(us.country.code, "US");
  assert.equal(us.country.currency, "USD");
});
