import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb } from "@aihot/backend/db";
import { getLaborIndexDetail, listLaborIndices, recomputeLaborIndices } from "../backend/compute.ts";

after(async () => {
  await closeDb();
});

test("labor-indices: recomputeLaborIndices persists definitions & snapshots and serves detail series", async () => {
  const points = await recomputeLaborIndices(new Date("2026-12-20T12:00:00Z"));
  assert.equal(points.length, 4);

  const list = await listLaborIndices();
  assert.equal(list.indices.length, 4);
  assert.ok(list.indices.every((i) => i.latest !== null));

  const detail = await getLaborIndexDetail("hiring-momentum");
  assert.ok(detail);
  assert.equal(detail.definition.slug, "hiring-momentum");
  assert.ok(detail.series.length >= 1);
});
