// Test-only English edition. Everything except ENGLISH is the site's own configuration; ENGLISH is switched on
// so the English code paths (on-demand translation, English pages, English feeds) run in tests. The terms and the
// privacy notice have no English edition, so they have no English card. The repository's
// site keeps `ENGLISH = null`. Loaded only through ./hook.ts.
import type { EnglishEdition } from "@aihot/contracts/site-config";

export * from "../../site/site.ts";

export const ENGLISH: EnglishEdition = {
  homeTitle: "Test Hot — AI industry news",
  topicsTitle: "Topics",
  description: "Test edition of the site: English pages, feeds and translations.",
  tagline: "Test edition",
  footerNote: null,
  keywords: ["test"],
  feedback: { lead: "Write to us", example: "e.g. a missing source", emailHint: "Email us" },
  reasonLabel: "Why it matters",
  editionWhen: { daily: "Daily at 08:00", weekly: "Mondays at 10:00", monthly: "The 1st at 10:30" },
  seoTitles: {
    hot: "Hot",
    all: "All",
    agent: "Agent",
    about: "About",
    latestReport: (kind, date) => `${kind} ${date}`,
    topic: (name) => name,
  },
  policyLinks: { terms: "Terms", privacy: "Privacy" },
  termsNotes: null,
  reports: {
    imprint: "Test",
    motto: "Test",
    descriptions: { daily: "Daily", weekly: "Weekly", monthly: "Monthly" },
    entry: { one: "top story", many: "top stories" },
    metricUnits: {
      sourcesCount: { one: "source", many: "sources" },
      firstPartyEvents: { one: "event", many: "events" },
      selectedCount: { one: "story", many: "stories" },
      reportsCovered: { one: "report", many: "reports" },
    },
    shareUnit: "stories",
    quiet: { title: "Quiet day", paragraph: "Nothing important today." },
  },
  about: {
    kicker: "About",
    description: "About the test edition.",
    headline: ["About", "this site"],
    lead: "{sources} sources.",
    sourcesFallback: "Many sources.",
    steps: { collect: "Collect", store: "Store", select: "Select", publish: "Publish" },
    maker: null,
    copyright: ["Copyright", " is held by the sources; see the ", "Chinese statement"],
  },
  agent: { search: { scope: "Search", ask: "Ask" } },
  cards: {
    site: { kicker: "Daily selection", title: "AI industry news, selected every day", subtitle: "Test edition." },
    all: { kicker: "All updates", title: "Latest updates from every source", subtitle: "Sorted by time, filterable by category and tag." },
    hot: { kicker: "Hot list", title: "What people are talking about in the last 48 hours", subtitle: "Heat index, trends and the public sources behind it.", accent: "hot" },
    daily: { kicker: "Daily report", title: "A daily report you can read in full", subtitle: "The day's most important updates." },
    weekly: { kicker: "Weekly report", title: "The week in review", subtitle: "The week's main threads and important releases." },
    monthly: { kicker: "Monthly report", title: "One month of change", subtitle: "The month's main threads and key events." },
    about: { kicker: "About", title: "About Test Hot", subtitle: "Test edition." },
    changelog: { kicker: "Changelog", title: "Test Hot changelog", subtitle: "Features, improvements, notices and removals." },
    feedback: { kicker: "Feedback", title: "Tell us what to improve", subtitle: "Content, features, integrations, or corrections and removal requests." },
    agent: { kicker: "Agent access", title: "Connect Test Hot to your agent", subtitle: "MCP, RSS and API; anonymous and read-only." },
  },
  glossary: {},
};
