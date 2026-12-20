import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Fastify from "fastify";
import { closeDb, sql } from "@aihot/backend/db";
import { AdminService } from "@aihot/backend/admin/service";
import type { Principal } from "@aihot/contracts/admin";
import { researchReportsServer } from "../server.ts";
import { collectEvidenceWindow, generateResearchReportDraft } from "../backend/service.ts";

const human: Principal = {
  actorType: "human",
  actor: "human:test-admin",
  role: "admin",
  scopes: ["content:read", "content:write"],
  tenantScope: null,
};

const agent: Principal = {
  actorType: "agent",
  actor: "mcp:test-agent",
  role: "agent",
  scopes: ["content:read", "content:write"],
  tenantScope: null,
  tokenId: 9001,
};

describe("research-reports PG17 integration", () => {
  let app: ReturnType<typeof Fastify>;
  const sourceId = "test-rr-src";
  const pubVisibleId = "test-rr-vis-1";
  const pubSuppressedId = "test-rr-sup-1";
  let createdReportId = 0;
  let createdSlug = "";

  before(async () => {
    await sql`
      INSERT INTO sources (id, name, kind, tier)
      VALUES (${sourceId}, 'Test Research Source', 'rss', 'T1')
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
    `;

    await sql`
      INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
      VALUES (${pubVisibleId}, ${sourceId}, ${pubVisibleId}, 'https://example.com/vis-1', 'Visible Hiring Signal', now(), now())
      ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title
    `;
    await sql`
      INSERT INTO publications (
        article_id, visibility, eligible, selected, title, original_title, summary,
        score, source_id, channel, url, discovered_at, timeline_at, sort_at, suppress_original
      )
      VALUES (
        ${pubVisibleId}, 'public', true, true, '可见招聘信号', 'Visible Hiring Signal', 'Hiring rose 5%',
        88, ${sourceId}, 'news', 'https://example.com/vis-1', now(), now(), now(), false
      )
      ON CONFLICT (article_id) DO UPDATE SET suppress_original = false, score = 88, timeline_at = now()
    `;

    await sql`
      INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
      VALUES (${pubSuppressedId}, ${sourceId}, ${pubSuppressedId}, 'https://example.com/sup-1', 'Suppressed Signal', now(), now())
      ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title
    `;
    await sql`
      INSERT INTO publications (
        article_id, visibility, eligible, selected, title, original_title, summary,
        score, source_id, channel, url, discovered_at, timeline_at, sort_at, suppress_original
      )
      VALUES (
        ${pubSuppressedId}, 'public', true, true, '被屏蔽信号', 'Suppressed Signal', 'Should not appear',
        99, ${sourceId}, 'news', 'https://example.com/sup-1', now(), now(), now(), true
      )
      ON CONFLICT (article_id) DO UPDATE SET suppress_original = true, score = 99, timeline_at = now()
    `;

    app = Fastify();
    researchReportsServer.http?.(app);
    await app.ready();
  });

  after(async () => {
    await app?.close();
    if (createdReportId) await sql`DELETE FROM research_reports WHERE id = ${createdReportId}`;
    await sql`DELETE FROM publications WHERE article_id IN (${pubVisibleId}, ${pubSuppressedId})`;
    await sql`DELETE FROM articles WHERE id IN (${pubVisibleId}, ${pubSuppressedId})`;
    await sql`DELETE FROM sources WHERE id = ${sourceId}`;
    await closeDb();
  });

  it("excludes suppress_original publications from evidence collection", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const pack = await collectEvidenceWindow(today, today);
    assert.ok(pack.publications.some((p) => p.id === pubVisibleId));
    assert.equal(pack.publications.some((p) => p.id === pubSuppressedId), false);
  });

  it("keeps drafts private, enforces L2 approval for agents, and serves published report + OG PNG", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const detail = await generateResearchReportDraft({ periodStart: today, periodEnd: today, reportKind: "weekly" });
    createdReportId = detail.report.id;
    createdSlug = detail.report.slug;
    assert.equal(detail.report.status, "draft");

    const draftRes = await app.inject({ method: "GET", url: `/api/research-reports/${createdSlug}` });
    assert.equal(draftRes.statusCode, 404);
    const draftOg = await app.inject({ method: "GET", url: `/og/research/${createdSlug}.png` });
    assert.equal(draftOg.statusCode, 404);

    const l2Res = await AdminService.publishResearchReport(agent, createdReportId, "Agent publish test", { dryRun: true });
    assert.ok(l2Res && "dryRun" in l2Res && l2Res.dryRun === true && l2Res.approval?.required === true && Boolean(l2Res.approval.approvalId));

    await AdminService.publishResearchReport(human, createdReportId, "Human publish verification");

    const pubList = await app.inject({ method: "GET", url: "/api/research-reports" });
    assert.equal(pubList.statusCode, 200);
    assert.ok((pubList.json() as { reports: Array<{ slug: string }> }).reports.some((r) => r.slug === createdSlug));

    const pubDetail = await app.inject({ method: "GET", url: `/api/research-reports/${createdSlug}` });
    assert.equal(pubDetail.statusCode, 200);

    const ogEn = await app.inject({ method: "GET", url: `/og/en/research/${createdSlug}.png` });
    assert.equal(ogEn.statusCode, 200, ogEn.body);
    assert.equal(ogEn.headers["content-type"], "image/png");
    const etag = ogEn.headers.etag as string;
    assert.ok(etag);

    const og304 = await app.inject({
      method: "GET",
      url: `/og/en/research/${createdSlug}.png`,
      headers: { "if-none-match": etag },
    });
    assert.equal(og304.statusCode, 304);
  });
});
