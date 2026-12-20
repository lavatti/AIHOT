import { test, expect, type Page } from "@playwright/test";
import { fakeApi, startWebServer, type WebServer } from "../web-server.ts";
import type { IncomingMessage } from "node:http";

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(Buffer.from(c));
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

interface MockToken {
  id: number;
  actor_label: string;
  token_prefix: string;
  scopes: string[];
  created_by: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
}

interface MockApproval {
  id: string;
  requester_actor: string;
  requester_type: "human" | "agent";
  action: string;
  subject: string;
  target_ids: string[];
  params_hash: string;
  diff: Array<{ path?: string; op?: string; field?: string; before: unknown; after: unknown }>;
  impact_summary: {
    affectedCount?: number;
    riskLevel?: string;
    warnings?: string[];
    resourceUrls?: Array<{ label: string; url: string }>;
    evidence?: {
      sourceName?: string;
      feedUrl?: string;
      kind?: string;
      weights?: { tier: string; threshold: number; participationMode: string; uses: string[] };
      safetyChecks?: Array<{ label: string; ok: boolean; detail: string }>;
    };
  };
  status: "pending_human" | "approved" | "rejected" | "expired";
  reason: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejected_reason: string | null;
  used_at: string | null;
  expires_at: string;
  created_at: string;
}

let web: WebServer;
let tokensState: MockToken[] = [];
let approvalsState: MockApproval[] = [];
let sourceDeleted = false;

function resetState() {
  const future = new Date(Date.now() + 30 * 86400_000).toISOString();
  const recent = new Date(Date.now() - 3600_000).toISOString();
  tokensState = [
    {
      id: 1,
      actor_label: "pilot-v1-agent",
      token_prefix: "aihot_adm_57f9b13b",
      scopes: ["ops:read", "sources:read", "sources:draft", "sources:write"],
      created_by: "admin:owner",
      created_at: recent,
      expires_at: future,
      last_used_at: recent,
      revoked_at: null,
      revoked_by: null,
    },
    {
      id: 2,
      actor_label: "retired-bot",
      token_prefix: "aihot_adm_00001111",
      scopes: ["ops:read"],
      created_by: "admin:owner",
      created_at: recent,
      expires_at: future,
      last_used_at: null,
      revoked_at: recent,
      revoked_by: "admin:owner",
    },
  ];

  approvalsState = [
    {
      id: "apr-source-with-evidence",
      requester_actor: "mcp:pilot-v1-agent:57f9b13b",
      requester_type: "agent",
      action: "sources.update",
      subject: "source:rss-personnel-today",
      target_ids: ["rss-personnel-today"],
      params_hash: "hash-1",
      diff: [{ before: { enabled: false, tier: "T2" }, after: { enabled: true, tier: "T1" } }],
      impact_summary: {
        affectedCount: 1,
        riskLevel: "medium",
        resourceUrls: [
          { label: "Source in Admin", url: "/admin/sources/rss-personnel-today" },
          { label: "RSS Feed", url: "https://www.personneltoday.com/feed/" },
        ],
        evidence: {
          sourceName: "Personnel Today",
          feedUrl: "https://www.personneltoday.com/feed/",
          kind: "rss",
          weights: { tier: "T1", threshold: 60, participationMode: "editorial", uses: ["timeline"] },
          safetyChecks: [
            { label: "https_scheme", ok: true, detail: "Feed uses HTTPS" },
            { label: "content_relevant", ok: true, detail: "Verified UK HR/labour market feed" },
          ],
        },
      },
      status: "pending_human",
      reason: "Enable Personnel Today RSS feed after verifying UK HR editorial quality",
      approved_by: null,
      approved_at: null,
      rejected_reason: null,
      used_at: null,
      expires_at: future,
      created_at: recent,
    },
    {
      id: "apr-historical-no-evidence",
      requester_actor: "mcp:pilot-v1-agent:57f9b13b",
      requester_type: "agent",
      action: "sources.update",
      subject: "source:rss-worklife-news",
      target_ids: ["rss-worklife-news"],
      params_hash: "hash-2",
      diff: [{ path: "patch", op: "replace", before: { enabled: false, tier: "T2", name: "WorkLife", id: "rss-worklife-news", health: "ok" }, after: { enabled: true, tier: "T1" } }],
      impact_summary: { affectedCount: 1, riskLevel: "medium" },
      status: "pending_human",
      reason: "Promote WorkLife feed to T1 after relevance audit",
      approved_by: null,
      approved_at: null,
      rejected_reason: null,
      used_at: null,
      expires_at: future,
      created_at: recent,
    },
    {
      id: "apr-content-moderate",
      requester_actor: "mcp:pilot-v1-agent:57f9b13b",
      requester_type: "agent",
      action: "content.moderate",
      subject: "article:art-123",
      target_ids: ["art-123"],
      params_hash: "hash-3",
      diff: [{ before: { hidden: false }, after: { hidden: true } }],
      impact_summary: {
        affectedCount: 1,
        riskLevel: "medium",
        resourceUrls: [{ label: "Article in Admin", url: "/admin/content/art-123" }],
        evidence: {
          sourceName: "Global Workforce Report",
          safetyChecks: [{ label: "visibility_change", ok: false, detail: "Hides article from public timeline" }],
        },
      },
      status: "pending_human",
      reason: "Hide duplicate off-topic press release",
      approved_by: null,
      approved_at: null,
      rejected_reason: null,
      used_at: null,
      expires_at: future,
      created_at: recent,
    },
  ];

  sourceDeleted = false;
}

test.beforeAll(async () => {
  resetState();
  const api = fakeApi(async (url, res, req) => {
    if (url.pathname === "/api/admin/me") {
      if (!req.headers.cookie?.includes("aihot_admin=1")) {
        res.statusCode = 401;
        return { error: "unauthorized" };
      }
      return { name: "Owner", csrf: "csrf-token", dev: false };
    }
    if (url.pathname === "/api/admin/nav-counts") return { approvalsPending: approvalsState.filter((a) => a.status === "pending_human").length };

    if (url.pathname === "/api/admin/tokens") {
      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const id = tokensState.length + 1;
        const tok: MockToken = {
          id,
          actor_label: String(body.actorLabel ?? "new-agent"),
          token_prefix: `aihot_adm_new0000${id}`,
          scopes: Array.isArray(body.scopes) ? body.scopes.map(String) : ["ops:read"],
          created_by: "admin:owner",
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
          last_used_at: null,
          revoked_at: null,
          revoked_by: null,
        };
        tokensState = [tok, ...tokensState];
        return { token: tok, plaintextToken: `aihot_adm_new0000${id}_secret_value_for_clipboard_test_123456` };
      }
      return { rows: tokensState };
    }
    const tokenMatch = /^\/api\/admin\/tokens\/(\d+)$/.exec(url.pathname);
    if (tokenMatch) {
      const id = Number(tokenMatch[1]);
      const tok = tokensState.find((t) => t.id === id);
      if (!tok) { res.statusCode = 404; return { error: "not_found" }; }
      if (req.method === "PATCH") {
        const body = await readJsonBody(req);
        tok.scopes = Array.isArray(body.scopes) ? body.scopes.map(String) : tok.scopes;
        return { token: tok };
      }
      if (req.method === "DELETE") {
        tok.revoked_at = new Date().toISOString();
        tok.revoked_by = "admin:owner";
        return { revoked: true };
      }
    }

    if (url.pathname === "/api/admin/settings") {
      return {
        contact: { wechatQr: null, feishuQr: null },
        targets: [
          {
            key: "telegram:main",
            purpose: "digest",
            kind: "telegram",
            enabled: true,
            enabled_at: "2026-12-19T12:00:00.000Z",
            config_ref: "TELEGRAM_MAIN",
            note: "Main Telegram channel",
            updated_at: "2026-12-19T12:00:00.000Z",
            deliveries_7d: 14,
            last_sent_at: "2026-12-20T06:00:00.000Z",
          },
          {
            key: "webhook:partner",
            purpose: "alerts",
            kind: "webhook",
            enabled: false,
            enabled_at: null,
            config_ref: "PARTNER_WEBHOOK",
            note: "Partner webhook",
            updated_at: "2026-12-19T12:00:00.000Z",
            deliveries_7d: 0,
            last_sent_at: null,
          },
        ],
        budgets: [],
        uiLocales: { public: ["en", "ru", "zh"], admin: ["en", "ru", "zh"] },
        appearance: { mode: "default", light: { bg: "#faf9f6", surface: "#ffffff", sidebar: "#fdfdfb", accent: "#176b75" } },
      };
    }

    if (url.pathname === "/api/admin/overview") {
      return {
        health: { dbOk: true, release: null, commit: "7c6a65b", adminMcpEnabled: true },
        sources: { total: 1, enabled: 1, failing: 0, degraded: 0 },
        runs: { stuckReceipts: 0, unknownDeliveries: 0, failedArticles: 0 },
        approvals: { pending: 1 },
        tokens: { active: 1 },
        recentAudit: [],
      };
    }

    if (url.pathname === "/api/admin/config") {
      return {
        site: { name: "LabourLens", subject: "labour-lens", timezone: "UTC", interfaceVersion: "2.0", englishEnabled: true, adminMcpEnabled: true, auditHashChainEnabled: true },
        categories: [
          { key: "ai-models", label: "Hiring" },
          { key: "ai-products", label: "Compensation" },
          { key: "industry", label: "Policy" },
        ],
        topics: [
          { slug: "ilo", name: "ILO", group: "company" },
          { slug: "bls", name: "BLS", group: "company" },
        ],
        selection: { thresholds: { T1: 60, T1_5: 65, T2: 76 }, understandFloor: 50, browseFloor: 40 },
        registry: {
          source: "static",
          configKey: "default",
          activeVersionId: null,
          activeVersionNum: null,
          sets: [],
          versions: [],
          activePayload: { categories: [], tags: { categoryTags: [], topicTags: [], entityTags: [], synonyms: {}, display: {} }, selection: { thresholds: { T1: 60 }, classes: {}, understandFloor: 50, browseFloor: 40 }, topics: { groups: [], items: [] } },
        },
      };
    }

    if (url.pathname === "/api/admin/runs") {
      return { queues: [], jobs: [], failedJobs: [], receipts: [], deliveries: [], laggingSources: [], failures: [], timeline: [], externalIngest: [] };
    }

    if (url.pathname === "/api/admin/models") {
      return {
        steps: [],
        usage: [],
        history: [{ id: 1, at: "2026-12-20T06:00:00.000Z", subject: "prefilter", before: { model: "m1" }, after: { model: "m2" }, reason: "Test", actor: "admin:owner" }],
        benches: [{ id: "run-1", label: "Bench 1", models: ["m1", "m2"], sample_size: 20, created_at: "2026-12-20T06:00:00.000Z" }],
      };
    }

    if (url.pathname === "/api/admin/feedback") {
      return { rows: [], total: 0, page: 1, pageSize: 20, bans: [] };
    }

    if (url.pathname === "/api/admin/content") {
      return { rows: [], total: 0, page: 1, pageSize: 20 };
    }

    if (url.pathname === "/api/admin/audit") {
      return { rows: [], total: 0, page: 1, pageSize: 50 };
    }

    if (url.pathname === "/api/admin/data-api") {
      return {
        plans: [
          { slug: "community", name: "Community / Research", rate_limit_rpm: 60, monthly_quota: 50000, allowed_endpoints: ["/api/data/v1/signals"] },
        ],
        keys: [
          {
            token_id: 1,
            actor_label: "partner-1",
            token_prefix: "aihot_adm_11112222",
            plan_slug: "community",
            org_name: "Acme HR",
            enabled: true,
            expires_at: "2027-01-20T06:00:00.000Z",
            revoked_at: null,
            last_used_at: "2026-12-20T06:00:00.000Z",
            used_month: 120,
            errors_month: 0,
            updated_by: "admin:owner",
            updated_at: "2026-12-20T06:00:00.000Z",
          },
        ],
        usageByEndpoint: [{ endpoint: "/api/data/v1/signals", requests_month: 120, errors_month: 0 }],
      };
    }

    if (url.pathname === "/api/admin/approvals") {
      return { rows: approvalsState };
    }
    const approveMatch = /^\/api\/admin\/approvals\/([^/]+)\/(approve|reject)$/.exec(url.pathname);
    if (approveMatch && req.method === "POST") {
      const [, id, decision] = approveMatch;
      const body = await readJsonBody(req);
      const apr = approvalsState.find((a) => a.id === id);
      if (!apr) { res.statusCode = 404; return { error: "not_found" }; }
      apr.status = decision === "approve" ? "approved" : "rejected";
      apr.approved_by = "admin:owner";
      apr.approved_at = new Date().toISOString();
      if (decision === "reject") apr.rejected_reason = String(body.reason ?? "");
      return { approval: apr };
    }

    if (url.pathname === "/api/admin/sources") {
      return {
        rows: [
          {
            id: "rss-empty-source",
            name: "Empty RSS Source",
            kind: "rss",
            config: { feedUrl: "https://example.com/feed.xml" },
            tier: "T2",
            participation_mode: "editorial",
            uses: ["timeline"],
            selection_class: "general",
            first_party: true,
            enabled: true,
            health: "ok",
            last_error: null,
            last_fetched_at: null,
            updated_at: new Date().toISOString(),
            stats: { total: 0, selected: 0 },
          },
        ],
        totals: { total: 1, enabled: 1, failing: 0, degraded: 0 },
        page: 1,
        useLabels: { timeline: "Timeline" },
      };
    }

    if (url.pathname === "/api/admin/sources/rss-empty-source") {
      if (req.method === "DELETE") {
        sourceDeleted = true;
        return { deleted: true, id: "rss-empty-source" };
      }
      return {
        source: {
          id: "rss-empty-source",
          name: "Empty RSS Source",
          kind: "rss",
          config: { feedUrl: "https://example.com/feed.xml" },
          tier: "T2",
          selection_class: "general",
          participation_mode: "editorial",
          uses: ["timeline"],
          tags: [],
          interval_minutes: 60,
          signal_group_id: null,
          owner_entity_id: null,
          site_fulltext: false,
          syndicate_fulltext: false,
          first_party: true,
          enabled: true,
          health: "ok",
          fail_count: 0,
          last_error: null,
          last_ok_at: null,
          last_fetched_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        runs: [],
        items: [],
        stats: { total: 0, last7d: 0, selected: 0 },
        history: [],
        useLabels: { timeline: "Timeline" },
      };
    }
  });
  web = await startWebServer(api, { AIHOT_COMMIT_SHA: "1c5ac40" });
});

test.beforeEach(async ({ context, page }) => {
  resetState();
  await context.addCookies([{ name: "aihot_admin", value: "1", url: web.origin }]);
  await page.addInitScript(() => localStorage.setItem("aihot-ui-locale", "en"));
});

test.afterAll(async () => {
  await web?.stop();
});

async function assertNoButtonOverlapOrWrapping(page: Page, containerSelector: string) {
  const issues = await page.evaluate((sel) => {
    const problems: string[] = [];
    const groups = Array.from(document.querySelectorAll(sel));
    for (const g of groups) {
      const buttons = Array.from(g.querySelectorAll("button, a")).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const rects = buttons.map((b) => ({
        text: (b.textContent ?? "").trim(),
        rect: b.getBoundingClientRect(),
        scrollW: b.scrollWidth,
        clientW: b.clientWidth,
      }));
      for (const item of rects) {
        if (item.rect.height > 40) {
          problems.push(`Button "${item.text}" wrapped vertically: height=${item.rect.height}`);
        }
        if (item.rect.width < 44) {
          problems.push(`Button "${item.text}" too narrow: width=${item.rect.width}`);
        }
        if (item.scrollW > item.clientW + 1) {
          problems.push(`Button "${item.text}" text clipped: scrollW=${item.scrollW} > clientW=${item.clientW}`);
        }
      }
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].rect;
          const b = rects[j].rect;
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 1 && overlapY > 1) {
            problems.push(`Buttons "${rects[i].text}" and "${rects[j].text}" overlap`);
          }
          if (Math.abs(a.top - b.top) >= 4) {
            problems.push(`Buttons "${rects[i].text}" and "${rects[j].text}" not on same horizontal row (top ${a.top} vs ${b.top})`);
          }
        }
      }
    }
    return problems;
  }, containerSelector);
  expect(issues, `Button layout issues: ${issues.join("; ")}`).toEqual([]);
}

test("Admin /admin/iam/tokens: geometry, ReasonDialog workflows, copy & revoke", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${web.origin}/admin/iam/tokens`, { waitUntil: "networkidle" });

  // No page overflow & no horizontal table scroll at 1280px
  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth > window.innerWidth,
    tableWrap: Array.from(document.querySelectorAll("div.overflow-x-auto")).some((d) => d.scrollWidth > d.clientWidth + 2),
  }));
  expect(overflow.doc).toBe(false);
  expect(overflow.tableWrap).toBe(false);

  await assertNoButtonOverlapOrWrapping(page, "table tbody tr td:last-child > div");

  // Last Used column or label is rendered
  await expect(page.getByText(/Last Used/i)).toBeVisible();

  // Create token -> one-time secret with break-all & copy
  await page.getByPlaceholder("labourlens-ops").fill("qa-agent");
  await page.getByRole("button", { name: "Create Token" }).click();
  const secretEl = page.getByTestId("issued-token-secret");
  await expect(secretEl).toBeVisible();
  const secretHasBreakAll = await secretEl.evaluate((el) => getComputedStyle(el).wordBreak === "break-all");
  expect(secretHasBreakAll).toBe(true);

  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: /Copied/ })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(secretEl).toHaveCount(0);

  // Edit Scopes opens a modal ReasonDialog (not an inline card)
  await page.getByRole("button", { name: "Edit Scopes" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "content:write" }).click();
  await dialog.getByPlaceholder(/Why are you making this change/i).fill("Grant content moderation");
  await dialog.getByRole("button", { name: "Save Scopes" }).click();
  await expect(dialog).toHaveCount(0);

  // Revoke opens a modal ReasonDialog
  await page.getByRole("button", { name: "Revoke" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByPlaceholder(/Why are you making this change/i).fill("Rotate key");
  await page.getByRole("dialog").getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("Admin /admin/approvals: card layout, clickable links, reason, historical diff, ReasonDialog", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${web.origin}/admin/approvals`, { waitUntil: "networkidle" });

  // No horizontal overflow at desktop or mobile
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

  // Every approval's reason is visibly rendered outside collapsed details
  await expect(page.getByText("Enable Personnel Today RSS feed after verifying UK HR editorial quality")).toBeVisible();
  await expect(page.getByText("Promote WorkLife feed to T1 after relevance audit")).toBeVisible();
  await expect(page.getByText("Hide duplicate off-topic press release")).toBeVisible();

  // Clickable links for both source and non-source subjects
  await expect(page.locator('a[href="/admin/sources/rss-personnel-today"]').first()).toBeVisible();
  await expect(page.locator('a[href="/admin/sources/rss-worklife-news"]').first()).toBeVisible();
  await expect(page.locator('a[href="/admin/content/art-123"]').first()).toBeVisible();

  // Historical approval without impact_summary.evidence still renders field-level diff visibly
  const historicalCard = page.locator("section").filter({ hasText: "source:rss-worklife-news" }).first();
  await expect(historicalCard.getByText(/enabled/i)).toBeVisible();
  await expect(historicalCard.getByText("T2", { exact: true })).toBeVisible();
  await expect(historicalCard.getByText("T1", { exact: true })).toBeVisible();
  // Unpatched fields from historical full-source before object must not render as bogus removals
  await expect(historicalCard.getByText("health:")).toHaveCount(0);

  // Reject uses ReasonDialog
  await page.getByRole("button", { name: "Reject" }).first().click();
  const rejectDialog = page.getByRole("dialog");
  await expect(rejectDialog).toBeVisible();
  await rejectDialog.getByPlaceholder(/Why are you making this change/i).fill("Need additional verification");
  await rejectDialog.getByRole("button", { name: "Reject" }).click();
  await expect(rejectDialog).toHaveCount(0);

  // Approve uses ReasonDialog
  await page.getByRole("button", { name: "Approve" }).first().click();
  const approveDialog = page.getByRole("dialog");
  await expect(approveDialog).toBeVisible();
  await approveDialog.getByPlaceholder(/Why are you making this change/i).fill("Verified and approved");
  await approveDialog.getByRole("button", { name: "Approve" }).click();
  await expect(approveDialog).toHaveCount(0);

  // Mobile viewport check
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("Admin /admin/sources/:id: single danger button (Delete) and ReasonDialog delete flow", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${web.origin}/admin/sources/rss-empty-source`, { waitUntil: "networkidle" });

  // Pause must NOT have danger styling (bg-hot); only Delete should be danger
  const headerDangerCount = await page.locator("header button.bg-hot").count();
  expect(headerDangerCount).toBe(1);

  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder(/Why are you making this change/i).fill("Remove unused empty test source");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/sources$/);
  expect(sourceDeleted).toBe(true);
});

test("Admin /admin/settings: split UI locales, Default/Custom 4 hex colors, and Notification destinations fit without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${web.origin}/admin/settings`, { waitUntil: "networkidle" });

  // Notification destinations card must fit its action buttons without horizontal scroll at 1440px
  const notifyOverflow = await page.evaluate(() => {
    const scroller = Array.from(document.querySelectorAll(".overflow-x-auto"))
      .find((el) => el.textContent?.includes("Main Telegram channel")) as HTMLElement | undefined;
    if (!scroller) return null;
    return { scrollWidth: scroller.scrollWidth, clientWidth: scroller.clientWidth };
  });
  expect(notifyOverflow).not.toBeNull();
  expect(notifyOverflow!.scrollWidth).toBeLessThanOrEqual(notifyOverflow!.clientWidth + 2);

  // Split Public vs Admin UI languages are both rendered with English locked
  await expect(page.getByText("Public Site UI Languages")).toBeVisible();
  await expect(page.getByText("Admin Panel UI Languages")).toBeVisible();

  // Default mode shows the 4 default hex codes readonly; Custom mode enables editing + Artanovskaya fill
  await expect(page.getByText("#faf9f6")).toBeVisible();
  await page.getByRole("button", { name: "Custom" }).click();
  await page.getByRole("button", { name: "Fill Artanovskaya Brandbook" }).click();
  await expect(page.getByRole("button", { name: "Apply Colors" })).toBeEnabled();
});

test("All Admin routes fit desktop (1440px) and mobile (375px) without page or compact-table horizontal overflow", async ({ page }) => {
  const routes = [
    "/admin",
    "/admin/config",
    "/admin/settings",
    "/admin/sources",
    "/admin/sources/rss-empty-source",
    "/admin/runs",
    "/admin/models",
    "/admin/feedback",
    "/admin/content",
    "/admin/approvals",
    "/admin/iam/tokens",
    "/admin/data-api",
    "/admin/audit",
  ];

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const r of routes) {
    await page.goto(`${web.origin}${r}`, { waitUntil: "networkidle" });
    const check = await page.evaluate(() => {
      const docOverflow = document.documentElement.scrollWidth > window.innerWidth;
      const badTables = Array.from(document.querySelectorAll(".overflow-x-auto"))
        .filter((el) => !el.querySelector("table.min-w-\\[900px\\], table.min-w-\\[760px\\]"))
        .filter((el) => el.scrollWidth > el.clientWidth + 2)
        .map((el) => el.textContent?.slice(0, 40) ?? "table");
      return { docOverflow, badTables };
    });
    expect(check.docOverflow, `Desktop doc overflow on ${r}`).toBe(false);
    expect(check.badTables, `Desktop table overflow on ${r}: ${check.badTables.join(", ")}`).toEqual([]);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  for (const r of routes) {
    await page.goto(`${web.origin}${r}`, { waitUntil: "networkidle" });
    const docOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(docOverflow, `Mobile doc overflow on ${r}`).toBe(false);
  }
});
