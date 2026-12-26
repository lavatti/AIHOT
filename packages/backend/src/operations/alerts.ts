// Operations alerts. The person reading them is the site owner, not an engineer: each
// message says what readers see, whether it heals by itself and what, if anything, the owner must do.
//   now   — readers are affected and it has not healed: sent at once, repeated hourly, recovery reported.
//   today — money at risk or only the owner can act: sent at once, repeated at most daily, recovery reported.
//   later — other follow-ups: one 09:00 list a day for the agent (the owner's only without one). A source's follow-up is
//           closed on its own: a fix removes it, and one judged not worth fixing is closed with a reason.
// A problem that turns more urgent is told at once. One that comes and goes (Finding.settles) recovers only after
// staying gone that long; back sooner, it is the same incident and nothing new is sent.
// A finding with agentOnly is still now or today, but it only wakes the agent: nothing is sent when it
// opens, nothing is sent when it clears, and it stays off the 09:00 digest.
// With an agent taking the alerts (notify/agent.ts), a now or today problem that is not the owner's own
// (Finding.owner) is handed to the agent instead. The owner hears of it when the same problem is handed over
// a third time in a day, or when it is still open HANDED_MS after the handoff, and from then on as above;
// an incident the agent judged not a fault (holdAlert) is not told before its hold ends. The agent is not
// woken for what is the owner's alone (owner "only" or "private"). While the channel to the agent fails, the owner hears everything again.
// The shared hub owns serial execution and retry; accepted events are never dispatched again here.
// Delivery goes through sendAlert (alert webhook or ops chat, internal-chat fallback; off unless FEISHU_INTERNAL_ENABLED).
import { collectionEnabled, modelCallsEnabled } from "../config.ts";
import { randomUUID } from "node:crypto";
import { addDays, beijingAt, beijingDate, beijingDay, beijingStamp, isValidDate } from "@aihot/contracts/time";
import { ALERTS, EDITION_TIMES } from "@aihot/site";
import { audit } from "../audit.ts";
import { NOTHING_TO_JUDGE } from "../content/materials.ts";
import { sql } from "../db.ts";
import { agentConfigured, agentTransportFindings, flushAgentEvents, handoffs, wakeAgent, wakeDigest } from "../notify/agent.ts";
import { duration, formatAlert, formatRecovery, formatReturn, type Finding, type FollowUp, type Level } from "../lib/alerts.ts";
import { sendAlert } from "../notify/feishu.ts";
import { stepsOnService } from "../editorial/models.ts";
import { backupConfigured, lastBackupStatus } from "./backup.ts";
import { GROUPING_WARN_AFTER_MS, waitingSelectedNews } from "./grouping.ts";
import { currentSignals } from "../events/hot.ts";
import { upstreamFindings } from "../media/upstream.ts";
import { serverModules } from "../modules.ts";
import { awaitingRelease, providerAccessRefused } from "../providers/receipts.ts";
import { evidenceCondition, listedCondition, selectedCondition } from "../publication/scope.ts";
import { SOURCE_PROBLEMS, sourceHealth } from "../sources/health.ts";

const REPEAT_MS: Record<Exclude<Level, "later">, number> = { now: 3600_000, today: 24 * 3600_000 };
/**
 * How long the agent has a problem before the owner hears of it too: readers affected now, the first hourly
 * reminder; otherwise time to ship a fix and retry it once (10-19..10-21 the agent closed its alerts within 25 minutes).
 */
const HANDED_MS: Record<Exclude<Level, "later">, number> = { now: 3600_000, today: 3 * 3600_000 };
/** The handoff that tells the owner a problem keeps coming back, counted over a day; told at most once a day. */
const RETURNS = 3;
const DAY_MS = 86_400_000;
const LEVEL_RANK: Record<Level, number> = { later: 0, today: 1, now: 2 };
/** An open problem told at one level that now needs a more urgent one (a provider's fault turning into the site's own). */
const escalated = (open: AlertEntry, f: Finding) => !!open.level && LEVEL_RANK[f.level] > LEVEL_RANK[open.level];

// Read at call time: only an explicit "true" enables model alerts.
const modelsOn = modelCallsEnabled;
/**
 * How long the site may go without a new article before it counts as stalled (ALERT_QUIET_MINUTES, else
 * the site's own setting; small source lists are quieter), and how long while editorial fetches keep
 * succeeding. At most a day: the check looks one day back.
 */
const QUIET_MINUTES = Math.min(Number(process.env.ALERT_QUIET_MINUTES || ALERTS.quietMinutes), 1440);
const QUIET_FETCHING_MINUTES = Math.min(Math.max(ALERTS.quietWhileFetchingMinutes, QUIET_MINUTES), 1440);

/** One check: the problems it finds now. `open` retains ongoing incidents, read once per round. */
type FindingWithCoverage = Finding & { coveredSourceFailures?: string[] };
type Check = (now: number, open: AlertState) => Promise<FindingWithCoverage[]>;

/** Checks that can open, downgrade or recover an incident during the ten-minute round. */
const INCIDENT_CHECKS: Check[] = [
  // Readers affected now
  contentCollection,
  sourcesFailing,
  selectedGrouping,
  contentProcessing,
  dailyReportFindings,
  // Money, and things only the owner can do
  providerFindings,
  refusedDeliveries,
  backupAge,
  upstreamFindings,
  moduleAlerts,
  agentTransportFindings,
];

/** The full list also includes work only read by the digest and on-demand operations pages. */
const ALL_CHECKS: Check[] = [
  ...INCIDENT_CHECKS,
  sourceFollowUps,
  missedHotStories,
  baiduPushFailing,
  unknownOutcomes,
  waitingQueues,
  moduleFollowUps,
];

/** Everything wrong right now, with its level. */
export async function collectFindings(now = Date.now(), open?: AlertState): Promise<Finding[]> {
  return withoutCoveredFindings(await readFindings(now, open));
}

async function readFindings(now: number, open?: AlertState, checks = ALL_CHECKS): Promise<FindingWithCoverage[]> {
  const announced = open ?? await alertState();
  const batches = await Promise.all(checks.map((check) => check(now, announced)));
  return batches.flat();
}

function withoutCoveredFindings(findings: FindingWithCoverage[]): Finding[] {
  const covered = new Set(findings.flatMap(finding => finding.coveredSourceFailures ?? []));
  return findings.filter(finding => !covered.has(finding.key));
}

// Content flow, judged by outcome: whatever broke (worker, egress proxy, models, queues), readers see
// a site that stops changing. Its persisted backlog survives worker restarts and paused valves.
async function contentCollection(now: number, open: AlertState): Promise<Finding[]> {
  if (!collectionEnabled() && !open["content.collect"]) return [];
  const [last] = await sql<{ at: Date | null }[]>`SELECT max(a.discovered_at) AS at FROM articles a
    JOIN sources s ON s.id = a.source_id WHERE s.participation_mode = 'editorial' AND a.discovered_at > now() - interval '1 day'`;
  const quietFor = last?.at ? now - last.at.getTime() : Infinity;
  if (quietFor <= QUIET_MINUTES * 60_000) return [];
  // Fetches still succeeding with nothing new is the sources being quiet, not collection stopping.
  const [fetching] = quietFor <= QUIET_FETCHING_MINUTES * 60_000 ? await sql`SELECT 1 FROM fetch_runs f JOIN sources s ON s.id = f.source_id
    WHERE s.participation_mode = 'editorial' AND f.status = 'ok' AND f.started_at > ${new Date(now - QUIET_MINUTES * 60_000)} LIMIT 1` : [];
  if (fetching) return [];
  // A site without an enabled source has nothing to collect.
  const [anySource] = await sql`SELECT 1 FROM sources WHERE enabled AND participation_mode = 'editorial' LIMIT 1`;
  if (!anySource) return [];
  return [{
    key: "content.collect",
    level: "now",
    title: "Site stopped collecting new articles",
    impact: last?.at ? `Readers see no new articles: last collected at ${beijingStamp(last.at)}` : "Readers see no new articles: none collected in the past 24h",
    heals: ALERTS.usualFlow ? `No, ${ALERTS.usualFlow}` : "No",
    action: "Send this to AI to investigate",
    agentFirst: true,
    detail: quietFor <= QUIET_FETCHING_MINUTES * 60_000
      ? `editorial articles.discovered_at has no new rows for > ${QUIET_MINUTES}m with no successful editorial fetch_runs (hot signals evaluated separately); check worker, sources.schedule, egress proxy, and fetch failures`
      : `editorial articles.discovered_at has no new rows for > ${QUIET_FETCHING_MINUTES}m (fetches still succeeding); check why new_count=0: parsing, dedupe, and ingestion`,
    since: last?.at ?? undefined,
  }];
}

/**
 * Many sources failing at once points at the site's way out, not at the sources: the site keeps changing
 * with what still works, so the stall above stays quiet. Each enabled source counts by its latest fetch,
 * however long ago: a failing one waits hours before it is fetched again, and collection may be paused or the
 * worker down meanwhile, so only a fetch that works again is recovery. Production, 30 days to 2026-10-28:
 * the egress proxy dropped on 10-05, 10-17 and 10-26 and 23–37% of the sources were failing at the worst;
 * at no other time more than 11.5%. Fewer than 50 failing sources are each one's own follow-up.
 * A provider's own server error (`<service> HTTP 5xx:`, receipts.ts assertAccepted) proved the way out works:
 * 2026-11-21 SocialData's search answered 500 for hours while every website fetched, and its X accounts alone
 * were half the sources. Such an outage is told once and then daily. Apply the overall threshold to open the
 * incident, then attribute it: when the other failures are below the minimum for a group alert, they stay
 * individual follow-ups and a provider-sized group can explain the incident. On 2026-11-25, 138 SocialData
 * errors and one unrelated timeout out of 922 sources otherwise looked like an outage of our own connection.
 * A 4xx (a refused key, a used-up budget) stays in the non-provider count.
 */
const FAILING_SHARE = 0.15;
const FAILING_SOURCES = 50;
/**
 * A provider's outage comes and goes: 2026-11-21..26 SocialData's alert opened and recovered 15 times (37
 * messages; on 11-24 twelve), the share of failing sources swinging around the threshold. Back within three
 * hours it is the same outage; replayed on those six days the owner would have had about 10 messages.
 */
const PROVIDER_OUTAGE_SETTLES_MS = 3 * 3600_000;
const PROVIDER_ANSWER = "^([a-z_]+) HTTP 5[0-9]{2}:";

async function sourcesFailing(now: number, open: AlertState): Promise<FindingWithCoverage[]> {
  if (!collectionEnabled() && !open["content.fetch"]) return [];
  const latest = sql`SELECT s.id, r.status, r.error, r.started_at FROM sources s CROSS JOIN LATERAL (
      SELECT status, error, started_at FROM fetch_runs f
      WHERE f.source_id = s.id AND f.status IN ('ok', 'failed') AND f.started_at <= ${new Date(now)}
      ORDER BY started_at DESC LIMIT 1) r
    WHERE s.enabled`;
  const [r] = await sql<{ fetched: number; failing: number; answered: string[] | null }[]>`
    SELECT count(*)::int AS fetched, count(*) FILTER (WHERE status = 'failed')::int AS failing,
      array_agg(id) FILTER (WHERE status = 'failed' AND error ~ ${PROVIDER_ANSWER}) AS answered FROM (${latest}) l`;
  const many = (n: number) => n >= FAILING_SOURCES && n >= r!.fetched * FAILING_SHARE;
  if (!r || !many(r.failing)) return [];
  const answered = r.answered ?? [];
  const otherFailures = r.failing - answered.length;
  const providerOutage = many(answered.length) || (answered.length >= FAILING_SOURCES && otherFailures < FAILING_SOURCES);
  const errors = await sql<{ error: string; n: number; first: Date }[]>`
    SELECT left(coalesce(error, ''), 120) AS error, count(*)::int AS n, min(started_at) AS first FROM (${latest}) l
    WHERE status = 'failed' GROUP BY 1 ORDER BY 2 DESC`;
  const detail = `Failing sources: ${Math.round((r.failing / r.fetched) * 100)}% (threshold ${FAILING_SHARE * 100}% and >= ${FAILING_SOURCES}), provider errors: ${answered.length}; top errors: ${errors.slice(0, 3).map((e) => `${e.error || "(none)"} ×${e.n}`).join("; ")}`;
  const since = new Date(Math.min(...errors.map((e) => e.first.getTime())));
  if (many(otherFailures) || !providerOutage) return [{
    key: "content.fetch",
    level: "now",
    title: "Many sources failing to fetch; new articles from these sources cannot enter",
    impact: `Out of ${r.fetched} recently fetched sources, ${r.failing} failed on their latest fetch; readers cannot see their new articles`,
    heals: "Scheduled fetches will resume once outbound network connectivity recovers, though articles from this window will arrive late; if connectivity stays down, nothing new enters",
    action: "Escalate to AI to check outbound proxy and fetch errors",
    detail,
    since,
  }];
  const providerError = new RegExp(PROVIDER_ANSWER);
  const providerErrors = errors.filter((e) => providerError.test(e.error));
  const services = [...new Set(providerErrors.map((e) => e.error.match(providerError)?.[1]).filter((s): s is string => !!s))];
  const providerSince = new Date(Math.min(...providerErrors.map((e) => e.first.getTime())));
  const names = services.map(providerName).join(", ");
  const stops = services.map((s) => provider(s)?.stops).filter(Boolean).join("; ");
  return [{
    key: "content.fetch",
    level: "today",
    owner: "only",
    title: `${names} outage: ${stops || "sources fetched via it are blocked"}`,
    impact: `Out of ${r.fetched} recently fetched sources, ${r.failing} failed on their latest fetch (${answered.length} due to ${names} errors); new content from affected sources is temporarily blocked`,
    heals: `Yes, scheduled fetches will resume once ${names} recovers, though articles from this window will arrive late`,
    action: "No action needed — upstream provider outage; another notice will follow on recovery",
    detail,
    since: providerSince,
    settles: PROVIDER_OUTAGE_SETTLES_MS,
    // The provider alert already covers these failures. Other errors and other problems on the same
    // source still need their own follow-up (2026-11-23: 55 copies of a single SocialData outage).
    coveredSourceFailures: answered.map(id => `sources.failing.${id}`),
  }];
}

/** Processing is checked while collection and models run, and while either of its incidents is open. */
const watchingProcessing = (open: AlertState) => (collectionEnabled() && modelsOn()) || !!open["content.grouping"] || !!open["content.process"];

async function selectedGrouping(now: number, open: AlertState): Promise<Finding[]> {
  if (!watchingProcessing(open)) return [];
  const waiting = (await waitingSelectedNews()).filter((item) => open["content.grouping"] || now - item.since.getTime() >= GROUPING_WARN_AFTER_MS);
  if (!waiting.length) return [];
  const manual = waiting.filter((item) => item.recovery === "manual").length;
  const receipt = waiting.some((item) => item.recovery === "receipt");
  return [{
    key: "content.grouping",
    level: "now",
    title: "Selected news stuck in deduplication check; not yet published",
    impact: `${waiting.length} article(s) meeting selection criteria have not finished deduplication and are not yet in curated picks; readers may see these updates late`,
    heals: manual ? `${manual} item(s) require manual intervention to recover${manual < waiting.length ? "; others are recovering automatically" : ""}`
      : receipt ? "Waiting for automatic recovery; paid requests with unknown outcomes auto-release once after 30 minutes" : "Still retrying automatically, but wait time has exceeded normal bounds",
    action: manual ? "Escalate to AI; verify billing or release with billing marked unknown under existing recovery authorization" : "Escalate to AI to check why items are waiting and prevent backlog",
    detail: waiting.slice(0, 8).map((item) => `${item.articleId}${item.receiptId ? ` receipt #${item.receiptId}` : ""}${item.error ? `: ${item.error.slice(0, 120)}` : ""}`).join("; "),
    since: waiting[0]!.since,
  }];
}

async function contentProcessing(now: number, open: AlertState): Promise<Finding[]> {
  if (!watchingProcessing(open)) return [];
  // An article still new two hours after discovery is overdue, and one failed in the last three hours counts.
  // While an announced incident is open, the windows stay where its first detection put them: time passing
  // cannot remove unfinished articles from it. The alert's duration starts at detection, not article age.
  const incident = open["content.process"];
  const detectedAt = incident ? Math.min(now, Date.parse(incident.since)) : now;
  const overdueBefore = now - 2 * 3600_000;
  const waitingAfter = new Date(detectedAt - 2 * 86400_000);
  const waitingBefore = new Date(incident ? Math.max(overdueBefore, detectedAt) : overdueBefore);
  const failedAfter = new Date(detectedAt - 3 * 3600_000);
  const unfinished = sql`(processing_state = 'new' AND discovered_at > ${waitingAfter} AND discovered_at < ${waitingBefore})
    OR (processing_state = 'failed' AND discovered_at > ${failedAfter})`;
  const [p] = await sql<{ waiting: number; failed: number; unreadable: number; oldest: Date | null }[]>`
    SELECT count(*) FILTER (WHERE processing_state = 'new')::int AS waiting,
           count(*) FILTER (WHERE processing_state = 'failed')::int AS failed,
           count(*) FILTER (WHERE processing_state = 'failed' AND processing_error = ${NOTHING_TO_JUDGE})::int AS unreadable,
           min(discovered_at) FILTER (WHERE processing_state = 'new') AS oldest
    FROM articles WHERE ${unfinished}`;
  // Many pages unreadable at once are an outage; the odd one (a paywall) may never open, so on its own it
  // does not keep an incident from closing.
  if (p!.waiting < 10 && p!.failed < 20 && !(incident && p!.waiting + p!.failed > p!.unreadable)) return [];
  const errors = await sql<{ error: string; n: number }[]>`
    SELECT left(coalesce(processing_error, '(none)'), 120) AS error, count(*)::int AS n FROM articles
    WHERE (${unfinished}) AND processing_error IS NOT NULL
    GROUP BY 1 ORDER BY 2 DESC LIMIT 3`;
  return [{
    key: "content.process",
    level: "now",
    title: "New content is stuck and not reaching the site",
    impact: [p!.waiting > 0 && `${p!.waiting} backlogged article(s) still waiting to process`, p!.failed > 0 && `${p!.failed} failed article(s) not yet recovered`]
      .filter(Boolean)
      .join("; ") + "; curated picks and trending stories will miss content",
    heals: p!.failed > 0 ? "Failed articles need recovery; service recovery alone does not clear the backlog" : "Queued articles will keep processing, but completion should be verified",
    action: "Escalate to AI",
    // Article age is useful detail; incident duration starts at first detection.
    detail: [p!.oldest && `oldest collected ${beijingStamp(p!.oldest)}`, errors.map((e) => `${e.error} (${e.n})`).join("; ") || "no recorded error"].filter(Boolean).join("; "),
  }];
}

// Content-group pushes the group's webhook refused (a removed bot, a changed address); nothing resends them.
async function refusedDeliveries(now: number, open: AlertState): Promise<Finding[]> {
  const incident = open["deliveries.failed"];
  const since = new Date((incident ? Date.parse(incident.since) : now) - 86400_000);
  const [refused] = await sql<{ n: number; target: string | null; response: string | null }[]>`
    SELECT count(*)::int AS n, max(t.note) AS target, left(max(d.response), 200) AS response FROM deliveries d JOIN notify_targets t ON t.key = d.target_key
    WHERE d.updated_at > ${since}
      AND (d.status = 'failed' OR (${!!incident} AND (d.status = 'unknown' OR (d.status IN ('pending','sending') AND d.attempts > 0))))
      AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'delivery.drop'
        AND a.subject = 'delivery:' || d.id AND a.created_at >= d.updated_at)`;
  if (!refused!.n) return [];
  return [{
    key: "deliveries.failed",
    level: "today",
    title: `Failed deliveries to ${refused!.target ?? "content group"}`,
    impact: `${refused!.n} notification(s) failed to deliver to ${refused!.target ?? "content group"}`,
    heals: "Will not retry automatically",
    action: "Escalate to AI; if the push bot was removed from the group, add it back",
    detail: refused!.response ?? "",
  }];
}

async function backupAge(now: number): Promise<Finding[]> {
  if (!backupConfigured()) return [];
  const last = await lastBackupStatus();
  // A failed archive updates backup.last too. Reuse the run history so repeated failures cannot
  // reset the age; before the first success, count from the first attempt rather than from now.
  const [runs] = await sql<{ last_ok: Date | null; first_attempt: Date | null }[]>`
    SELECT max(finished_at) FILTER (WHERE status = 'ok') AS last_ok, min(started_at) AS first_attempt
    FROM job_runs WHERE job = 'ops.backup'`;
  const lastOk = Math.max(runs?.last_ok?.getTime() ?? 0, last?.uploaded ? Date.parse(last.at) : 0);
  const since = lastOk || runs?.first_attempt?.getTime() || now;
  const age = now - since;
  const state = last?.filesError ? `DB uploaded, attachment archive failed: ${last.filesError}` : last?.uploaded === false ? "not uploaded" : "";
  if (age > 50 * 3600_000) {
    return [{
      key: "backup.failed",
      level: "today",
      title: "Database backup has failed for two consecutive days",
      impact: lastOk ? `If the server fails, the last ${duration(age)} of data may not be fully recoverable` : "No successful full backup yet; data may not be recoverable if the server fails",
      heals: "No",
      action: "Escalate to AI",
      detail: `${lastOk ? "Last success" : "First backup attempt"} ${beijingStamp(since)}${state ? `; ${state}` : ""}; check ops.backup run logs`,
      since: new Date(since),
    }];
  }
  if (!last || !last.uploaded || age > 30 * 3600_000) {
    return [{ key: "backup.stale", level: "later", title: "Database backup has not succeeded in over 24 hours", detail: last ? `Last attempt ${beijingStamp(last.at)}${state ? ` (${state})` : ""}; check ops.backup` : "No successful backup recorded yet" }];
  }
  return [];
}

/**
 * Baidu's push (operations/baidu-push.ts) failing for a whole day: a revoked token or a site that lost its
 * verification does not heal, while Baidu answering "please retry later" for an hour does. Readers see
 * nothing; new pages reach Baidu later, so it is a follow-up.
 */
async function baiduPushFailing(now: number): Promise<FollowUp[]> {
  const [r] = await sql<{ since: Date | null; error: string | null }[]>`
    WITH last_ok AS (SELECT max(started_at) AS at FROM job_runs WHERE job = 'seo.baidu-push' AND status = 'ok')
    SELECT min(f.started_at) AS since, (array_agg(f.error ORDER BY f.started_at DESC))[1] AS error
    FROM job_runs f, last_ok
    WHERE f.job = 'seo.baidu-push' AND f.status = 'failed' AND f.started_at > coalesce(last_ok.at, '-infinity') AND f.started_at <= ${new Date(now)}`;
  if (!r?.since || now - r.since.getTime() < DAY_MS) return [];
  return [{
    key: "seo.baidu-push",
    level: "later",
    title: "Baidu active push has failed for 24 hours",
    detail: `seo.baidu-push has failed continuously since ${beijingStamp(r.since)}; latest: ${(r.error ?? "").slice(0, 200)}; 401 = invalid token (refresh BAIDU_PUSH_TOKEN in production backend.env), 400 site error = lost site verification (baidu-site-verification tag on home page)`,
    since: r.since,
  }];
}

/** What the site's modules find. */
async function moduleAlerts(now: number): Promise<Finding[]> {
  const batches = await Promise.all(serverModules().map((m) => (m.alerts ? m.alerts(now) : Promise.resolve([]))));
  return batches.flat();
}

/**
 * One follow-up per source and problem, so fixing a source removes its own line. A quiet source is left to
 * the weekly report: being slow, or too new to have a rhythm, is nothing anyone can fix, and may never end.
 */
async function sourceFollowUps(now: number): Promise<FollowUp[]> {
  if (!collectionEnabled()) return [];
  return (await sourceHealth(now)).flatMap(group => SOURCE_PROBLEMS.flatMap(p => group[p.problem].map((s): FollowUp => ({
    key: `sources.${p.problem}.${s.id}`, level: "later", title: `${group.name} source "${s.name}": ${p.title}`,
    detail: `${s.id}: ${p.describe(s)}; ${p.action}`, observedAt: p.observedAt(s) ?? undefined,
  }))));
}

/**
 * Hot stories in the last 24 hours with broad independent participation (≥ 10), zero selected public
 * reports and at most one editorial source: usually a missing official account or editorial blind spot.
 * Stays agent-only in the 09:00 digest so the owner is never pinged while ops patrol can investigate.
 */
const HOT_BLIND_SPOT_PARTICIPANTS = 10;

async function missedHotStories(now: number): Promise<FollowUp[]> {
  if (!collectionEnabled() || !modelsOn()) return [];
  const at = new Date(now);
  const since = new Date(now - DAY_MS);
  const rows = await sql<{ story_id: number; title: string; parts: number; ed_sources: number }[]>`
    WITH hot AS (
      SELECT cs.story_id, count(DISTINCT cs.participant_key)::int AS parts
      FROM ${currentSignals()} cs
      WHERE cs.observed_at > ${since} AND cs.observed_at <= ${at}
      GROUP BY cs.story_id
      HAVING count(DISTINCT cs.participant_key) >= ${HOT_BLIND_SPOT_PARTICIPANTS}
    ),
    blind AS (
      SELECT h.story_id, st.title, h.parts,
             (SELECT count(DISTINCT p.source_id)::int
              FROM facts f JOIN fact_articles fa ON fa.fact_id = f.id
              JOIN publications p ON p.article_id = fa.article_id
              JOIN sources s ON s.id = p.source_id
              WHERE f.story_id = h.story_id AND ${evidenceCondition()}
                AND ${listedCondition(at)} AND NOT p.backfill
                AND s.participation_mode = 'editorial' AND s.tier <> 'EXCLUDE_MP'
                AND p.timeline_at <= ${at}) AS ed_sources
      FROM hot h
      JOIN stories st ON st.id = h.story_id AND st.merged_into IS NULL
      WHERE NOT EXISTS (
        SELECT 1 FROM facts f JOIN fact_articles fa ON fa.fact_id = f.id
        JOIN publications p ON p.article_id = fa.article_id
        WHERE f.story_id = h.story_id AND ${evidenceCondition()} AND ${selectedCondition(at)}
      )
    )
    SELECT story_id, title, parts, ed_sources
    FROM blind
    WHERE ed_sources <= 1
    ORDER BY parts DESC, story_id ASC`;
  if (rows.length === 0) return [];
  const shown = rows.slice(0, 5).map((r) => `s=${r.story_id} "${r.title.slice(0, 40)}" (${r.parts} participants, ${r.ed_sources} editorial sources)`).join("; ");
  const extra = rows.length > 5 ? `; +${rows.length - 5} more (${rows.slice(5).map((r) => `s=${r.story_id}`).join(", ")})` : "";
  return [{
    key: "hot.blind-spot",
    level: "later",
    agentOnly: true,
    agentType: "alert.hot-coverage",
    title: `${rows.length} trending story(ies) lack curated picks and sufficient editorial source coverage`,
    detail: `${shown}${extra}; check for missing official sources, unlinked entity attribution, or blocked body extraction`,
  }];
}

/** Paid requests and content-group pushes whose outcome is not known yet. */
async function unknownOutcomes(): Promise<FollowUp[]> {
  const out: FollowUp[] = [];

  const [r] = await sql<{ receipts: number; services: string | null; deliveries: number; targets: string | null }[]>`
    SELECT (SELECT count(*)::int FROM receipts WHERE ${awaitingRelease()}) AS receipts,
           (SELECT string_agg(DISTINCT service || '/' || purpose, ', ') FROM receipts WHERE ${awaitingRelease()}) AS services,
           (SELECT count(*)::int FROM deliveries WHERE status = 'unknown') AS deliveries,
           (SELECT string_agg(DISTINCT t.note, ', ') FROM deliveries d JOIN notify_targets t ON t.key = d.target_key WHERE d.status = 'unknown') AS targets`;
  if (r!.receipts > 0) {
    out.push({ key: "receipts.unknown", level: "later", title: `${r!.receipts} paid request(s) have unconfirmed outcomes`, detail: `${r!.services}; requests still blocking publication need billing verification or authorized release` });
  }
  if (r!.deliveries > 0) out.push({ key: "deliveries.unknown", level: "later", title: `${r!.deliveries} content group delivery(ies) have unknown status`, detail: `Check whether ${r!.targets ?? "content group"} received them, then mark or resend` });
  return out;
}

/** Runnable jobs (deferred ones excluded) that have waited more than two hours. */
async function waitingQueues(now: number): Promise<FollowUp[]> {
  const queues = await sql<{ name: string; n: number; oldest: Date }[]>`
    SELECT name, count(*)::int AS n, min(start_after) AS oldest FROM pgboss.job
    WHERE state IN ('created', 'retry') AND start_after <= now() AND name NOT LIKE 'cron.%' GROUP BY 1`;
  return queues.filter((q) => now - q.oldest.getTime() > 2 * 3600_000).map((q): FollowUp => (
    { key: `queue.${q.name}`, level: "later", title: `Background job queued > 2 hours: ${q.name}`, detail: `${q.n} waiting, oldest waiting ${duration(now - q.oldest.getTime())}` }));
}

/** The site's modules' follow-ups. */
async function moduleFollowUps(now: number): Promise<FollowUp[]> {
  const batches = await Promise.all(serverModules().map((m) => (m.followUps ? m.followUps(now) : Promise.resolve([]))));
  return batches.flat();
}

/** Current routing describes possible impact; recent failed calls do not prove every step has stopped. */
async function modelStops(service: string, models?: ReadonlySet<string>): Promise<string> {
  const steps = await stepsOnService(service, models);
  return steps.length ? `${steps.join(", ")} may be affected` : "No active pipeline steps currently use this model service";
}
/** `stops` is for the services that are not models; a model service's follows from the steps that use it. */
const PROVIDERS: Record<string, { name: string; where: string; stops?: string }> = {
  llm: { name: "Default LLM service", where: "the LLM provider console" },
  zhipu: { name: "Zhipu", where: "Zhipu Open Platform" },
  dashscope: { name: "Alibaba Cloud DashScope", where: "Alibaba Cloud DashScope Console" },
  deepseek: { name: "DeepSeek", where: "DeepSeek Open Platform" },
  mimo: { name: "Xiaomi MiMo", where: "Xiaomi MiMo Open Platform" },
  socialdata: { name: "SocialData", stops: "new content from X (Twitter) cannot be collected", where: "SocialData dashboard" },
  jina: { name: "Jina", stops: "full text for some articles cannot be fetched", where: "Jina dashboard" },
  dajiala: { name: "Dajiala", stops: "new WeChat Official Account articles cannot be collected", where: "Dajiala dashboard" },
};
const provider = (service: string) => serverModules().find((module) => module.providers?.[service])?.providers?.[service] ?? PROVIDERS[service];
export const providerName = (service: string) => provider(service)?.name ?? service;
export const providerStops = async (service: string, models?: ReadonlySet<string>): Promise<string> => {
  const p = provider(service);
  return p ? (p.stops ?? modelStops(service, models)) : "related features stopped";
};
export const providerConsole = (service: string) => provider(service)?.where ?? `${service} dashboard`;

const REFUSED_PREFIX = "provider.refused.";

/** Paid services that refuse us (no balance, a dead key), and daily budgets used up. */
async function providerFindings(now: number, open: AlertState): Promise<Finding[]> {
  const out: Finding[] = [];
  const ongoing = Object.keys(open).filter(key => key.startsWith(REFUSED_PREFIX)).map(key => key.slice(REFUSED_PREFIX.length).split(":")[0]!);
  const failures = await sql<{ service: string; model: string | null; error: string; n: number; latest: Date }[]>`
    SELECT service, model, error, count(*)::int AS n, max(started_at) AS latest FROM receipt_attempts a
    WHERE status = 'failed' AND (started_at > ${new Date(now - 3600_000)} OR service = ANY(${ongoing})) AND error IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM receipt_attempts good WHERE good.service = a.service AND good.model IS NOT DISTINCT FROM a.model AND good.status = 'received' AND good.started_at > a.started_at)
    GROUP BY service, model, error ORDER BY latest DESC`;
  const models = new Map<string, { service: string; model: string | null; n: number; last: string; latest: number }>();
  for (const p of failures) {
    if (!providerAccessRefused(p.service, p.error)) continue;
    const key = `${REFUSED_PREFIX}${p.service}${p.model === null ? "" : `:${encodeURIComponent(p.model)}`}`;
    const summary = models.get(key) ?? { service: p.service, model: p.model, n: 0, last: p.error.slice(0, 200), latest: p.latest.getTime() };
    summary.n += p.n;
    models.set(key, summary);
  }
  for (const [key, p] of models) {
    if (!open[key] && p.latest <= now - 3600_000) continue;
    const service = p.service;
    const scope = p.model === null ? undefined : new Set([p.model]);
    const unused = scope && !provider(service)?.stops && !(await stepsOnService(service, scope)).length;
    out.push({
      key,
      level: unused ? "later" : "today",
      ...(unused ? {} : { owner: true as const }),
      title: unused ? `Legacy model restriction on ${providerName(service)} still unverified` : `${providerName(service)} refused calls; check account or quota`,
      impact: unused ? "Current pipeline steps do not use these restricted models; legacy restriction still unverified" : await providerStops(service, scope),
      heals: "Access must be restored first, then failed jobs confirmed resumed",
      action: `Check balance, plan, and spending cap in ${providerConsole(service)}; after topping up or restoring access, ask AI to verify calls and rerun failed jobs (if everything looks normal in the console, send this to AI to investigate)`,
      detail: `${p.model !== null ? `model ${p.model}; ` : ""}refused ${p.n} times since last success with no subsequent successful call: ${p.last}`,
    });
  }
  const capped = await sql<{ service: string; per_day: number; used: number }[]>`
    SELECT b.service, b.per_day, count(a.id)::int AS used FROM budgets b
    JOIN receipt_attempts a ON a.service = b.service AND a.origin = 'live' AND a.started_at > now() - interval '1 day'
    WHERE b.per_day > 0 GROUP BY 1, 2 HAVING count(a.id) >= b.per_day`;
  for (const c of capped) {
    out.push({
      key: `budget.day.${c.service}`,
      level: "later",
      title: `${providerName(c.service)} 24-hour call quota exhausted`,
      impact: `${await providerStops(c.service)} until quota frees up over time`,
      heals: "Yes, quota recovers on a rolling 24-hour window",
      action: "No action needed this time; raise the cap if this happens frequently",
      detail: `${c.used} calls in 24h, cap ${c.per_day} (budgets table)`,
    });
  }
  return out;
}

type PrivateNotice = ReturnType<typeof formatAlert> & { id: string; recovery: boolean };

interface AlertEntry {
  title: string;
  since: string;
  sentAt?: string;
  /** The level last told: a problem that turns more urgent is told at once (escalated). */
  level?: Level;
  /** Finding.settles of the latest finding, and the first round that no longer found it. */
  settles?: number;
  goneAt?: string;
  agentOnly?: true;
  privateOwner?: true;
  privateNotice?: PrivateNotice;
  handedAt?: string;
}
type AlertState = Record<string, AlertEntry>;

async function saveAlertEntry(key: string, entry: AlertEntry) {
  await sql`INSERT INTO settings (key, value, updated_by) VALUES ('alerts.state', ${sql.json({ [key]: entry } as never)}, 'alerts')
            ON CONFLICT (key) DO UPDATE SET value = coalesce(settings.value, '{}'::jsonb) || EXCLUDED.value, updated_at = now()`;
}

const DAILY_PREFIX = "report.daily:";
const dailyDate = (key: string) => key.startsWith(DAILY_PREFIX) && isValidDate(key.slice(DAILY_PREFIX.length))
  ? key.slice(DAILY_PREFIX.length) : undefined;
/** Missing dailies are looked for, and announced ones followed, over the last seven Beijing calendar days. */
const dailyScanFrom = (now: number) => addDays(beijingDate(now), -6);

async function alertState(): Promise<AlertState> {
  const [row] = await sql<{ value: AlertState }[]>`SELECT value FROM settings WHERE key = 'alerts.state'`;
  return { ...(row?.value ?? {}) };
}

/** When the owner was last told that a problem keeps coming back, by key, for the last day. */
async function returnsTold(now: number): Promise<Record<string, string>> {
  const [row] = await sql<{ value: Record<string, string> }[]>`SELECT value FROM settings WHERE key = 'alerts.returns'`;
  return Object.fromEntries(Object.entries(row?.value ?? {}).filter(([, at]) => now - Date.parse(at) < DAY_MS));
}

/** A handed-over incident the agent judged not a fault: until when and why. `since` ties it to that incident. */
export interface HeldAlert { since: string; until: string; reason: string; by: string; at: string }

async function savedHolds(): Promise<Record<string, HeldAlert>> {
  const [row] = await sql<{ value: Record<string, HeldAlert> }[]>`SELECT value FROM settings WHERE key = 'alerts.held'`;
  return row?.value ?? {};
}

/**
 * The agent looked at an incident it was handed and judged it not a fault (10-25: a quiet Saturday morning
 * escalated as "停止收录"): the owner is not told of that incident before `until`, a day at most. Past it, or
 * for a later incident, the handoff runs as before. Audited.
 */
export async function holdAlert(key: string, reason: string, until: Date, actor: string, now = Date.now()): Promise<HeldAlert> {
  if (!reason?.trim()) throw new Error("reason is required");
  if (!(until.getTime() > now && until.getTime() <= now + DAY_MS)) throw new Error("hold until a time within the next day");
  const open = (await alertState())[key];
  if (!open?.handedAt || open.sentAt) throw new Error(`not an open incident the agent has and the owner was not told of: ${key}`);
  const before = (await savedHolds())[key] ?? null;
  const held: HeldAlert = { since: open.since, until: until.toISOString(), reason: reason.trim(), by: actor, at: new Date(now).toISOString() };
  await sql.begin(async (tx) => {
    // Merged by key in the row itself, so holds written at the same time all stand; ended ones are dropped here.
    await tx`INSERT INTO settings (key, value, updated_by) VALUES ('alerts.held', ${tx.json({ [key]: held } as never)}, ${actor})
             ON CONFLICT (key) DO UPDATE SET value = coalesce((SELECT jsonb_object_agg(k, v) FROM jsonb_each(settings.value) AS e(k, v)
               WHERE (v->>'until')::timestamptz > ${new Date(now)}), '{}'::jsonb) || EXCLUDED.value,
               updated_by = EXCLUDED.updated_by, updated_at = now()`;
    await audit(actor, "alert.hold", `alert:${key}`, held.reason, before, held, { db: tx });
  });
  return held;
}

async function dailyReportFindings(now: number, open: AlertState): Promise<Finding[]> {
  if (!collectionEnabled() || !modelsOn()) return [];
  const today = beijingDate(now);
  const [activity] = await sql<{ first_report: string | null; first_attempt: Date | null }[]>`
    SELECT (SELECT min(key) FROM reports WHERE kind = 'daily') AS first_report,
           (SELECT min(started_at) FROM job_runs WHERE job = 'reports.compose') AS first_attempt`;
  const starts = [activity?.first_report, activity?.first_attempt && beijingDate(activity.first_attempt)]
    .filter((date): date is string => !!date && isValidDate(date)).sort();
  const start = starts[0] ?? today;
  // New gaps and announced editions alike are followed for the scan window; settleDailies closes older ones.
  const from = dailyScanFrom(now);
  const dates = new Set(Object.keys(open).map(dailyDate).filter((date): date is string => !!date && date >= from));
  for (let date = from; date <= today; date = addDays(date, 1)) {
    if (date >= start) dates.add(date);
  }
  const overdue = [...dates].filter(date => now >= beijingAt(date, EDITION_TIMES.daily).getTime() + 2 * 3600_000).sort();
  if (!overdue.length) return [];
  const published = new Set((await sql<{ key: string }[]>`SELECT key FROM reports WHERE kind = 'daily' AND key IN ${sql(overdue)}`).map(r => r.key));
  return overdue.filter(date => !published.has(date)).map(date => ({
    key: `${DAILY_PREFIX}${date}`, level: "now",
    title: `Daily report for ${date} has not been generated yet`, impact: `Readers cannot see the daily report for ${date}`,
    heals: "Not yet generated; check run logs to confirm whether manual catch-up is needed",
    action: "Send this to AI to investigate and rerun",
    detail: `reports daily ${date} missing; check reports.compose run logs`,
  }));
}

/**
 * Announced editions this round did not find, because generation is paused or they fell out of the scan
 * window. Only an edition that exists has recovered (checkAlerts says so); one still missing stays open
 * quietly within the window, and past it is closed with one message instead of being reminded about forever.
 */
async function settleDailies(open: AlertState, found: Set<string>, now: number): Promise<{ missing: Set<string>; sent: string[] }> {
  const missing = new Set<string>();
  const sent: string[] = [];
  const dates = Object.keys(open).filter((key) => !found.has(key)).map(dailyDate).filter((date): date is string => !!date);
  if (!dates.length) return { missing, sent };
  const published = new Set((await sql<{ key: string }[]>`SELECT key FROM reports WHERE kind = 'daily' AND key IN ${sql(dates)}`).map((r) => r.key));
  for (const date of dates.filter((date) => !published.has(date))) {
    const key = `${DAILY_PREFIX}${date}`;
    if (date >= dailyScanFrom(now)) {
      missing.add(key);
      continue;
    }
    await sendAlert(`Daily report for ${date} could not be generated; stopping reminders`, [`Readers cannot see the daily report for ${date}; missing since ${beijingStamp(new Date(open[key]!.since))}, now past the 7-day scan window`]);
    sent.push(`${key}:expired`);
    delete open[key];
  }
  return { missing, sent };
}

/**
 * Every 10 minutes: new problems and recoveries of the now/today levels go out; follow-ups wait for 09:00.
 */
export async function checkAlerts(now = Date.now()) {
  const state = await alertState();
  const all = withoutCoveredFindings(await readFindings(now, state, INCIDENT_CHECKS));
  const handing = agentConfigured() && !all.some((f) => f.key === "webhook.transport");
  const returns = await returnsTold(now);
  const holds = await savedHolds();
  const sent: string[] = [];
  async function tellPrivate(key: string, entry: AlertEntry, message: ReturnType<typeof formatAlert>, recovery = false) {
    const notice = entry.privateNotice ?? { ...message, id: `alert-private-${randomUUID()}`, recovery };
    if (!entry.privateNotice) {
      // The hub may accept a notice before its response is lost. Keep its exact key and text across runs.
      entry = { ...entry, privateNotice: notice };
      await saveAlertEntry(key, entry);
      state[key] = entry;
    }
    if (await sendAlert(notice.title, notice.lines, notice.id) === "pending") return;
    if (notice.recovery) delete state[key];
    else state[key] = { ...entry, sentAt: new Date(now).toISOString(), privateNotice: undefined };
    sent.push(notice.recovery ? `${key}:recovered` : key);
  }
  for (const [key, entry] of Object.entries(state)) {
    if (entry.privateNotice) await tellPrivate(key, entry, entry.privateNotice);
  }
  for (const f of all) {
    const open = state[f.key];
    if (open?.privateNotice) continue;
    if (f.level === "later") {
      // Switching before the first check changes the impact, not whether access has recovered.
      if (f.key.startsWith(REFUSED_PREFIX) && !open) state[f.key] = { title: f.title, since: new Date(now).toISOString() };
      continue;
    }
    if (f.agentOnly) {
      const since = open?.since ?? (f.since ?? new Date(now)).toISOString();
      state[f.key] = { title: f.title, since, agentOnly: true };
      continue;
    }
    if (handing && !f.owner && !open?.sentAt) {
      const handedAt = open?.handedAt ?? new Date(now).toISOString();
      const hold = holds[f.key];
      const held = !!hold && hold.since === open?.since && now < Date.parse(hold.until);
      if (held || now - Date.parse(handedAt) < HANDED_MS[f.level]) {
        // Before this round's handoff is published, the earlier ones of the day are counted.
        const earlier = open || returns[f.key] ? 0 : await handoffs(f.key, new Date(now - DAY_MS));
        if (earlier >= RETURNS - 1) {
          const msg = formatReturn(f, earlier + 1);
          await sendAlert(msg.title, msg.lines);
          returns[f.key] = new Date(now).toISOString();
          sent.push(`${f.key}:repeated`);
        }
        state[f.key] = { title: f.title, since: open?.since ?? (f.since ?? new Date(now)).toISOString(), handedAt };
        continue;
      }
    }
    if (open?.sentAt && now - Date.parse(open.sentAt) <= REPEAT_MS[f.level] && !escalated(open, f)) continue;
    const since = open ? new Date(open.since) : (f.since ?? new Date(now));
    // Claim AI was notified only after the hub actually accepts this incident's wake; persist the occurrence
    // timestamp first so a failed owner send or crash after waking cannot mint a second incident ID on retry.
    let woken = false;
    if (handing && f.agentFirst) {
      if (!open) {
        const entry = { title: f.title, since: since.toISOString() };
        state[f.key] = entry;
        await saveAlertEntry(f.key, entry);
      }
      woken = await wakeAgent({ ...f, since }, now);
    }
    // A problem the agent has had and not closed: the owner learns it is the agent's, and for how long.
    const shown = handing && !f.owner && open?.handedAt
      ? { ...f, heals: `AI has been handling for ${duration(now - Date.parse(open.handedAt))} without resolution`, action: "Ask AI where it is stuck; it will let you know if your input is needed" }
      : woken
        ? { ...f, action: "AI has been automatically notified to investigate and will reach out if it cannot fix it or needs your decision; a recovery notice will follow" }
        : f;
    const msg = formatAlert(shown, since, now, !!open?.sentAt);
    const entry = { ...open, title: f.title, since: since.toISOString() };
    if (f.owner === "private") {
      await tellPrivate(f.key, { ...entry, privateOwner: true }, msg);
      continue;
    }
    await sendAlert(msg.title, msg.lines);
    state[f.key] = { ...entry, sentAt: new Date(now).toISOString(), level: f.level };
    sent.push(f.key);
  }
  for (const f of all) {
    const open = state[f.key];
    if (!open) continue;
    const { settles: _settles, goneAt: _goneAt, ...entry } = open;
    // An incident told before levels were kept: from here on its level is the one found now.
    if (entry.sentAt && !entry.level) entry.level = f.level;
    state[f.key] = f.settles ? { ...entry, settles: f.settles } : entry;
  }
  const found = new Set(all.map((f) => f.key));
  const dailies = await settleDailies(state, found, now);
  sent.push(...dailies.sent);
  for (const [key, open] of Object.entries(state)) {
    if (found.has(key) || dailies.missing.has(key) || open.privateNotice) continue;
    // An agent-only incident was never told to the owner, so clearing it stays quiet too.
    if (open.agentOnly || !open.sentAt) {
      delete state[key];
      continue;
    }
    // Gone for less than its settling time, counted from the first round that no longer found it: it may
    // come back as the same incident, so nothing is told yet.
    const goneAt = open.settles ? Date.parse(open.goneAt ?? new Date(now).toISOString()) : null;
    if (goneAt !== null && now - goneAt < open.settles!) {
      state[key] = { ...open, goneAt: new Date(goneAt).toISOString() };
      continue;
    }
    const msg = formatRecovery(open.title, new Date(open.since), goneAt ?? now);
    if (open.privateOwner) {
      await tellPrivate(key, open, msg, true);
      continue;
    }
    const [dropped] = key === "deliveries.failed" ? await sql`SELECT count(*)::int AS n FROM deliveries d
      WHERE d.status IN ('failed','skipped') AND d.updated_at>${new Date(Date.parse(open.since)-86400_000)}
        AND EXISTS(SELECT 1 FROM audit_log a WHERE a.action='delivery.drop' AND a.subject='delivery:' || d.id AND a.created_at>=d.updated_at)` : [];
    if (dropped?.n) await sendAlert(`Follow-up closed: ${open.title}`, [`${dropped.n} older notification(s) marked as dropped without resending; delivery unconfirmed`]);
    else await sendAlert(msg.title, msg.lines);
    sent.push(`${key}:${dropped?.n ? "closed" : "recovered"}`);
    delete state[key];
  }
  await sql`INSERT INTO settings (key, value, updated_by) VALUES ('alerts.state', ${sql.json(state as never)}, 'alerts')
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  await sql`INSERT INTO settings (key, value, updated_by) VALUES ('alerts.returns', ${sql.json(returns)}, 'alerts')
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  // Revisit every open incident: a crash between saving the owner's alert and dispatching cannot lose it.
  // Transport receipts retain IDs across uncertain responses, independently from owner reminders.
  for (const f of all) if (f.level !== "later" && f.key !== "webhook.transport" && f.owner !== "only" && f.owner !== "private" && state[f.key]) {
    await wakeAgent({ ...f, since: new Date(state[f.key]!.since) }, now);
  }
  await flushAgentEvents();
  return { open: Object.keys(state), sent };
}

/**
 * What a closure covers. "observed": the failures seen by its time (a fix whose old failures still sit in
 * the window): any new one reopens it, as on 10-17 when HN detail failures went on after "fixed". "ongoing":
 * the condition itself, judged acceptable (an upstream that fails a few times a day and recovers, dates
 * missing by rule): it holds through new failures for a week, then the condition is listed and judged again.
 * A source that stops working is another follow-up (`sources.failing.*`), never covered by either.
 */
export type ClosureScope = "observed" | "ongoing";
const ONGOING_CLOSURE_MS = 7 * 86_400_000;

/** A follow-up someone judged not worth fixing: who, when and why; `until` ends an ongoing closure. */
export interface DismissedFollowUp { title: string; reason: string; by: string; at: string; until?: string }

/** The follow-ups closed as not to be fixed, by key. */
async function savedDismissals(): Promise<Record<string, DismissedFollowUp>> {
  const [row] = await sql<{ value: Record<string, DismissedFollowUp> }[]>`SELECT value FROM settings WHERE key = 'alerts.dismissed'`;
  return row?.value ?? {};
}

/** The closures still covering a current follow-up (ClosureScope). */
export async function dismissedFollowUps(findings?: Finding[], now = Date.now()): Promise<Record<string, DismissedFollowUp>> {
  const current = findings ?? await sourceFollowUps(now);
  return Object.fromEntries(Object.entries(await savedDismissals()).filter(([key, closed]) => {
    const finding = current.find(f => f.key === key);
    if (!finding) return false;
    if (closed.until) return now < Date.parse(closed.until);
    return !finding.observedAt || finding.observedAt.getTime() <= Date.parse(closed.at);
  }));
}

/**
 * Closes a current source follow-up as not to be fixed, with the reason (audited): the digest stops listing
 * it. Only these name one source and one problem; a follow-up that counts many records would hide records
 * that arrive later. `scope` says what it covers (ClosureScope); disappearance also lapses the closure.
 */
export async function dismissFollowUp(key: string, reason: string, actor: string, now = Date.now(), scope: ClosureScope = "observed"): Promise<DismissedFollowUp> {
  if (!reason?.trim()) throw new Error("reason is required");
  const finding = (await sourceFollowUps(now)).find((f) => f.key === key);
  if (!finding) throw new Error(`not a current source follow-up: ${key}`);
  const before = (await savedDismissals())[key] ?? null;
  const dismissed: DismissedFollowUp = { title: finding.title, reason: reason.trim(), by: actor, at: new Date(now).toISOString(),
    ...(scope === "ongoing" ? { until: new Date(now + ONGOING_CLOSURE_MS).toISOString() } : {}) };
  await sql.begin(async (tx) => {
    await tx`INSERT INTO settings (key, value, updated_by) VALUES ('alerts.dismissed', ${tx.json({ [key]: dismissed } as never)}, ${actor})
             ON CONFLICT (key) DO UPDATE SET value = settings.value || EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
    await audit(actor, "followup.dismiss", `followup:${key}`, dismissed.reason, before, dismissed, { db: tx });
  });
  return dismissed;
}

/** Undoes a closure (audited): the digest lists the follow-up again while it lasts. Null when it is not closed. */
export async function restoreFollowUp(key: string, reason: string, actor: string): Promise<DismissedFollowUp | null> {
  if (!reason?.trim()) throw new Error("reason is required");
  const before = (await savedDismissals())[key];
  if (!before) return null;
  await sql.begin(async (tx) => {
    await tx`UPDATE settings SET value = value - ${key}::text, updated_by = ${actor}, updated_at = now() WHERE key = 'alerts.dismissed'`;
    await audit(actor, "followup.restore", `followup:${key}`, reason.trim(), before, null, { db: tx });
  });
  return before;
}

/** 09:00: the open follow-ups, one list; nothing when there are none. Closures whose problem is gone lapse here.
 *  Agent-only handoffs stay on the ops list and are not part of the owner's message. */
export async function sendDigest(now = Date.now()) {
  const findings = await readFindings(now);
  // A source's closure remains in effect while a provider alert temporarily covers its failure.
  const dismissed = await dismissedFollowUps(findings, now);
  const lapsed = Object.keys(await savedDismissals()).filter((key) => !dismissed[key]);
  if (lapsed.length) await sql`UPDATE settings SET value = value - ${sql.array(lapsed)}::text[], updated_at = now() WHERE key = 'alerts.dismissed'`;
  const found = withoutCoveredFindings(findings).filter((f) => f.level === "later");
  const items = found.filter((f) => !dismissed[f.key] && !f.agentOnly);
  const lines = items.map((f, i) => `${i + 1}. ${f.title}${f.detail ? `\n   ${f.detail}` : ""}`);
  // Once the hub has the list, the agent works through it alone and passes on what is still the owner's. Without
  // an agent, or when the list did not get through, the owner gets it as before.
  const taken = found.some(f => !dismissed[f.key]) && await wakeDigest(beijingDate(now), lines.length || found.length);
  const toldOwner = lines.length > 0 && !taken;
  if (toldOwner) await sendAlert(`📋 System Daily Digest · ${beijingDay(now)}`, ["The following items need follow-up (see details below; you can forward any item to AI to handle):", ...lines]);
  await flushAgentEvents();
  return { items: lines.length, toldOwner };
}
