# UI Locale call-site inventory

Generated from the committed tree `8c1ef3d` (the feature branch's final code commit) by an AST walk of every web file that calls `useT`, `useContentT`, `useLocale` or `translator`. One row per top-level component or helper. Nested helpers are counted in the component that contains them.

## Method

- **Locale sources.** `useT()` returns `uiTranslator(useUiLocale())`, which reads the stored UI Locale (`aihot-ui-locale`, default `en`). `useContentT()` and `translator(useLocale())` read the content locale from the address (`localeOf(pathname)`). `useLocale()` is the address itself. `L(zh, en)` returns a phrase `{zh, en}` and has no locale of its own: the translator that consumes it decides the language.
- **Classification.** *UI*: only `useT`. *Content*: only the content hooks. *Mixed*: both, which is expected where a control's label is UI text and its link or data is content. *UI (translator passed in)*: a helper whose `t` parameter comes from a component that calls `useT()`; each such call site was checked by hand. *No translator*: components with only `L` phrases or helpers without a translator.
- **Request, URL, cache-key sinks.** A content-locale value (or a `t`/`tc` argument) found inside a call named like `apiIn`, `fetch`, `loadSuggestions`, `localizePath`, `feedPath`, `feedLink`, `reportsUrl`, `ogPath` or `navigate`. A UI translation in such a call is a failure; the regression test `tests/ui-locale-call-sites.test.ts` enforces that rule.
- **Background work.** A component can start background work only through a request it makes. The mutating calls (`fetch` with a method, `useFetcher`, `sendBeacon`) are listed in the last column. None of them receives an interface translation. English on-demand translation is started by server-side rendering of an English page, which the content locale selects; no interface setting is sent.

## Summary

- Files: 73; component rows: 205.
- Content: 73
- Mixed: UI strings + content locale (URL/data): 48
- UI: 55
- UI (translator passed in from useT): 6
- no translator (L phrases or helpers only): 23
- UI rows whose translation reaches a request, URL, cache key or navigation: **0** (automated; `tests/ui-locale-call-sites.test.ts`).
- UI rows that receive a content-locale value into a request-building call: **0**.
- Content rows whose locale reaches a request or URL: by design (the address selects the edition).
- Admin: no component in `routes/admin` or `features/admin` calls a locale hook; the Admin area is pinned to Chinese through `UiLocalePin` (see the architecture document, section 17).

## Rows

| File | Component | Locale source | Classification | `t` calls | `tc` calls | Content locale reaches | Mutates (`fetch`/POST) |
|---|---|---|---|---:|---:|---|---|
| web/components/shell/BackLink.tsx | `BackLink` | `useT` → UI | UI | 6 | 0 | — | no |
| web/components/shell/Chrome.tsx | `BackToTop` | `useT` → UI | UI | 1 | 0 | — | no |
| web/components/shell/EnglishHint.tsx | `EnglishHint` | `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/components/shell/FontSelect.tsx | `FontSelect` | `useT` → UI | UI | 3 | 0 | — | no |
| web/components/shell/LanguageSwitch.tsx | `LanguageSwitch` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 1 | 0 | — | no |
| web/components/shell/LanguageSwitch.tsx | `UiLanguageSwitch` | `useT` → UI | UI | 1 | 0 | — | no |
| web/components/shell/MoreMenu.tsx | `MoreMenu` | `useT` → UI | UI | 6 | 0 | — | no |
| web/components/shell/PhoneBar.tsx | `BackButton` | `useT` → UI | UI | 4 | 0 | — | no |
| web/components/shell/Sidebar.tsx | `Rail` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 4 | 0 | — | no |
| web/components/shell/Sidebar.tsx | `SideLink` | `useT` → UI | UI | 2 | 0 | — | no |
| web/components/shell/Sidebar.tsx | `Sidebar` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 6 | 0 | — | no |
| web/components/shell/TabBar.tsx | `TabBar` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 4 | 0 | — | no |
| web/components/shell/ThemeSwitch.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/components/shell/ThemeSwitch.tsx | `ThemeSwitch` | `useT` → UI | UI | 3 | 0 | — | no |
| web/components/ui/Badge.tsx | `SameEventBadge` | `useT` → UI | UI | 2 | 0 | — | no |
| web/components/ui/Badge.tsx | `SelectedBadge` | `useT` → UI | UI | 1 | 0 | — | no |
| web/components/ui/FilterSearch.tsx | `FilterSearch` | `useT` → UI | UI | 1 | 0 | — | no |
| web/components/ui/IntentLink.tsx | `PressedPrefetch` | `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/components/ui/Kicker.tsx | `Kicker` | `useContentT` → content | Content | 1 | 0 | — | no |
| web/components/ui/Lightbox.tsx | `Lightbox` | `useT` → UI | UI | 5 | 0 | — | no |
| web/components/ui/OutlineSheet.tsx | `OutlineSheet` | `useT` → UI | UI | 2 | 0 | — | no |
| web/components/ui/Score.tsx | `ScoreLabel` | `useT` → UI | UI | 3 | 0 | — | no |
| web/components/ui/Sheet.tsx | `Sheet` | `useT` → UI | UI | 2 | 0 | — | no |
| web/components/ui/Tabs.tsx | `PillTabs` | `useLocale` → content (URL path) | Content | 0 | 0 | `localizePath` | no |
| web/components/ui/TopicLinks.tsx | `TopicLinks` | `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/entry.server.tsx | `handleRequest` | `translator(locale)` → content | Content | 6 | 0 | — | no |
| web/features/about/SignalRiver.tsx | `SignalRiver` | `useT` → UI | UI | 10 | 0 | — | no |
| web/features/about/SignalRiver.tsx | `kindName` | none (helper receives a translator, or uses `L` phrases) | UI (translator passed in from useT) | 5 | 0 | — | no |
| web/features/agent/CodeBlock.tsx | `CopyButton` | `useT` → UI | UI | 3 | 0 | — | no |
| web/features/agent/panels.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/features/agent/panels.tsx | `ApiPanel` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 78 | 0 | — | no |
| web/features/agent/panels.tsx | `McpPanel` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 42 | 0 | — | no |
| web/features/agent/panels.tsx | `RssPanel` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 20 | 0 | `feedPath` | no |
| web/features/changelog/text.tsx | `dateHeading` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/features/copy/CopyPage.tsx | `CopyPage` | `useT` → UI | UI | 4 | 0 | — | no |
| web/features/feed/DayList.tsx | `Pagination` | `useT` → UI | UI | 3 | 0 | — | no |
| web/features/feed/FeedItem.tsx | `(module)` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 4 | 0 | — | no |
| web/features/feed/Filters.tsx | `ActiveFilters` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 5 | 0 | — | no |
| web/features/feed/Filters.tsx | `CategoryTabs` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/features/feed/Filters.tsx | `FeedBar` | `useT` → UI | UI | 4 | 0 | — | no |
| web/features/feed/Filters.tsx | `FilterButton` | `useT` → UI | UI | 2 | 0 | — | no |
| web/features/feed/Filters.tsx | `FilterSheet` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/features/feed/Filters.tsx | `SearchButton` | `useT` → UI | UI | 1 | 0 | — | no |
| web/features/feed/Filters.tsx | `SearchField` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 3 | 0 | `localizePath` | no |
| web/features/feed/Filters.tsx | `TagClear` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 3 | 0 | — | no |
| web/features/feed/HotTopics.tsx | `HotTopics` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 4 | 0 | — | no |
| web/features/feed/HotTopics.tsx | `TrendMark` | `useT` → UI | UI | 4 | 0 | — | no |
| web/features/feed/ReadingGroup.tsx | `Developments` | `useT` → UI | UI | 0 | 0 | — | no |
| web/features/feed/ReadingGroup.tsx | `GroupButton` | `useT` → UI | UI | 0 | 0 | — | no |
| web/features/feed/ReadingGroup.tsx | `GroupSheet` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 3 | 0 | `reportsUrl` | no |
| web/features/feed/ReadingGroup.tsx | `LoadState` | `useT` → UI | UI | 1 | 0 | — | no |
| web/features/feed/ReadingGroup.tsx | `SheetRow` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 1 | 0 | — | no |
| web/features/feed/ReadingGroup.tsx | `Sources` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 1 | 0 | — | no |
| web/features/feed/ReadingGroup.tsx | `developmentsLabel` | none (helper receives a translator, or uses `L` phrases) | UI (translator passed in from useT) | 1 | 0 | — | no |
| web/features/feed/ReadingGroup.tsx | `labelOf` | none (helper receives a translator, or uses `L` phrases) | UI (translator passed in from useT) | 2 | 0 | — | no |
| web/features/feed/Timeline.tsx | `DayHeader` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 5 | 0 | — | no |
| web/features/feed/Timeline.tsx | `FeedEnd` | `useT` → UI | UI | 4 | 0 | — | no |
| web/features/feed/Timeline.tsx | `Timeline` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 8 | 0 | — | yes |
| web/features/feed/parts.tsx | `MediaThumbs` | `useT` → UI | UI | 1 | 0 | — | no |
| web/features/feed/parts.tsx | `StarButton` | `useT` → UI | UI | 2 | 0 | — | no |
| web/features/hot/Delta.tsx | `Delta` | `useT` → UI | UI | 6 | 0 | — | no |
| web/features/hot/Faces.tsx | `Faces` | `useT` → UI | UI | 1 | 0 | — | no |
| web/features/hot/Faces.tsx | `FacesButton` | `useT` → UI | UI | 4 | 0 | — | no |
| web/features/hot/Sparkline.tsx | `Sparkline` | `useT` → UI | UI | 1 | 0 | — | no |
| web/features/item/ItemChrome.tsx | `ItemGone` | `useT` → UI | UI | 6 | 0 | — | no |
| web/features/item/ItemChrome.tsx | `ItemPreview` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 8 | 0 | — | no |
| web/features/item/ItemChrome.tsx | `shareOrCopy` | `translator(locale)` → content | Content | 2 | 0 | `localizePath` | no |
| web/features/item/MediaGallery.tsx | `MediaGallery` | `useT` → UI | UI | 3 | 0 | — | no |
| web/features/item/PosterSheet.tsx | `PosterSheet` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 7 | 0 | — | yes |
| web/features/item/QuotedPost.tsx | `Author` | `useT` → UI | UI | 1 | 0 | — | no |
| web/features/item/QuotedPost.tsx | `QuotedPost` | `useT` → UI | UI | 2 | 0 | — | no |
| web/features/item/ReaderTools.tsx | `ActionsSheet` | `useT` → UI | UI | 1 | 0 | — | no |
| web/features/item/ReaderTools.tsx | `ReaderToolbar` | `useT` → UI | UI | 5 | 0 | — | no |
| web/features/item/StoryFollowups.tsx | `Followups` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/features/item/StoryFollowups.tsx | `StoryFollowups` | `useT` → UI | UI | 2 | 0 | — | no |
| web/features/report/IssueDots.tsx | `IssueDots` | `useContentT` → content; `useLocale` → content (URL path) | Content | 1 | 0 | — | no |
| web/features/report/Nameplate.tsx | `Nameplate` | `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/features/report/ReportLayout.tsx | `ReportLayout` | `useContentT` → content | Content | 3 | 0 | — | no |
| web/features/report/ReportNav.tsx | `ArchiveSection` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 1 | 0 | `apiIn`, `fetch`, `localizePath` | yes |
| web/features/report/ReportNav.tsx | `KindSwitch` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 1 | 0 | — | no |
| web/features/report/ReportNav.tsx | `ReportArchive` | `useT` → UI; `useContentT` → content; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 3 | 1 | — | no |
| web/features/report/ReportNav.tsx | `ReportPhoneNav` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `Coverage` | `useContentT` → content | Content | 1 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `FollowUp` | `useContentT` → content | Content | 2 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `FrontPage` | `useContentT` → content; `useLocale` → content (URL path) | Content | 14 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `History` | `useContentT` → content; `useLocale` → content (URL path) | Content | 2 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `LeadPicture` | `useContentT` → content | Content | 1 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `Masthead` | `useContentT` → content; `useLocale` → content (URL path) | Content | 9 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `Neighbours` | `useContentT` → content; `useLocale` → content (URL path) | Content | 2 | 0 | `neighbourLabel` | no |
| web/features/report/ReportPaper.tsx | `Original` | `useContentT` → content | Content | 2 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `Overview` | `useContentT` → content | Content | 3 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `QuietFront` | `useContentT` → content | Content | 1 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `Related` | `useContentT` → content | Content | 1 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `ReportPaper` | `useContentT` → content; `useLocale` → content (URL path) | Content | 9 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `Source` | `useContentT` → content | Content | 1 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `Story` | `useContentT` → content; `useLocale` → content (URL path) | Content | 2 | 0 | — | no |
| web/features/report/ReportPaper.tsx | `reportOutline` | `translator(locale)` → content | Content | 4 | 0 | — | no |
| web/features/report/format.ts | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/features/report/format.ts | `archiveGroups` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/features/report/format.ts | `archiveMark` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/features/report/format.ts | `counted` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/features/report/format.ts | `dailyWindowLabel` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/features/report/format.ts | `dateLine` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/features/report/format.ts | `dateMark` | `translator(locale)` → content | Content | 5 | 0 | — | no |
| web/features/report/format.ts | `entriesUnit` | `translator(locale)` → content | Content | 0 | 0 | — | no |
| web/features/report/format.ts | `headline` | `translator(locale)` → content | Content | 3 | 0 | — | no |
| web/features/report/format.ts | `metricItems` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/features/report/format.ts | `neighbourLabel` | `translator(locale)` → content | Content | 5 | 0 | — | no |
| web/features/report/format.ts | `periodGrid` | `translator(locale)` → content | Content | 11 | 0 | — | no |
| web/features/report/format.ts | `recentIssues` | `translator(locale)` → content | Content | 4 | 0 | — | no |
| web/features/search/SearchOverlay.tsx | `SearchOverlay` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 10 | 0 | `loadSuggestions`, `localizePath` | no |
| web/features/story/HeatChart.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/features/story/HeatChart.tsx | `HeatChart` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 11 | 0 | — | no |
| web/lib/format.ts | `timeAgo` | `translator(locale)` → content | Content | 4 | 0 | — | no |
| web/lib/i18n.ts | `useContentT` | `translator(locale)` → content; `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/lib/link.tsx | `Link` | `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/lib/link.tsx | `NavLink` | `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/lib/link.tsx | `useNavigate` | `useLocale` → content (URL path) | Content | 0 | 0 | `navigate` | no |
| web/lib/seo.ts | `breadcrumbLd` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/lib/seo.ts | `reportDescription` | `translator(locale)` → content | Content | 6 | 0 | — | no |
| web/lib/seo.ts | `reportTitle` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/lib/seo.ts | `siteLd` | `translator(locale)` → content | Content | 8 | 0 | `feedPath` | no |
| web/lib/seo.ts | `storyLd` | `translator(locale)` → content | Content | 1 | 0 | `ogPath` | no |
| web/root.tsx | `ErrorBoundary` | `useT` → UI | UI | 9 | 0 | — | no |
| web/root.tsx | `Layout` | `useContentT` → content; `useLocale` → content (URL path) | Content | 1 | 0 | `feedPath` | no |
| web/root.tsx | `SiteShell` | `useT` → UI | UI | 1 | 0 | — | no |
| web/root.tsx | `meta` | `translator(locale)` → content | Content | 3 | 0 | — | no |
| web/routes/about.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/about.tsx | `AboutPage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 15 | 0 | — | no |
| web/routes/about.tsx | `Figure` | `useT` → UI | UI | 0 | 0 | — | no |
| web/routes/about.tsx | `Latest` | `useT` → UI | UI | 1 | 0 | — | no |
| web/routes/about.tsx | `Maker` | `useT` → UI | UI | 6 | 0 | — | no |
| web/routes/about.tsx | `MakerFace` | `useT` → UI | UI | 1 | 0 | — | no |
| web/routes/about.tsx | `QrCard` | `useT` → UI | UI | 1 | 0 | — | no |
| web/routes/about.tsx | `figure` | none (helper receives a translator, or uses `L` phrases) | UI (translator passed in from useT) | 1 | 0 | — | no |
| web/routes/about.tsx | `meta` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/routes/about.tsx | `stagesOf` | none (helper receives a translator, or uses `L` phrases) | UI (translator passed in from useT) | 16 | 0 | — | no |
| web/routes/agent.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/agent.tsx | `AgentPage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 22 | 0 | `localizePath` | yes |
| web/routes/agent.tsx | `meta` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/routes/agent.tsx | `tabMeta` | `translator(locale)` → content | Content | 14 | 0 | — | no |
| web/routes/all.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/all.tsx | `AllPage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 14 | 0 | — | no |
| web/routes/all.tsx | `meta` | `translator(locale)` → content | Content | 5 | 0 | — | no |
| web/routes/changelog.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/changelog.tsx | `ChangelogPage` | `useT` → UI | UI | 14 | 0 | — | no |
| web/routes/changelog.tsx | `Day` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/changelog.tsx | `meta` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/routes/daily-archive.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/daily-archive.tsx | `DailyArchive` | `useContentT` → content; `useLocale` → content (URL path) | Content | 5 | 0 | — | no |
| web/routes/daily-archive.tsx | `meta` | `translator(locale)` → content | Content | 6 | 0 | — | no |
| web/routes/feedback.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/feedback.tsx | `FeedbackAside` | `useT` → UI | UI | 3 | 0 | — | no |
| web/routes/feedback.tsx | `FeedbackPage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 30 | 0 | — | yes |
| web/routes/feedback.tsx | `meta` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/routes/feedback.tsx | `refusal` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/home.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/home.tsx | `Home` | `useContentT` → content; `useLocale` → content (URL path) | Content | 0 | 1 | — | no |
| web/routes/home.tsx | `meta` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/routes/hot.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/hot.tsx | `Badges` | `useT` → UI | UI | 2 | 0 | — | no |
| web/routes/hot.tsx | `HeatPanel` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 6 | 0 | — | no |
| web/routes/hot.tsx | `HotPage` | `useT` → UI | UI | 21 | 0 | — | no |
| web/routes/hot.tsx | `Lead` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/hot.tsx | `Row` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/hot.tsx | `Runner` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/hot.tsx | `Voices` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/hot.tsx | `meta` | `translator(locale)` → content | Content | 4 | 0 | — | no |
| web/routes/item.tsx | `ArticleOutline` | `useT` → UI | UI | 2 | 0 | — | no |
| web/routes/item.tsx | `ItemView` | `useT` → UI; `useContentT` → content; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 33 | 9 | `localizePath` | yes |
| web/routes/item.tsx | `dailyName` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/routes/item.tsx | `meta` | `translator(locale)` → content | Content | 3 | 0 | — | no |
| web/routes/more.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/more.tsx | `MorePage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 11 | 0 | `feedPath` | no |
| web/routes/more.tsx | `RowLink` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/more.tsx | `meta` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/routes/more.tsx | `tools` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/report-detail.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/report-detail.tsx | `ReportDetailPage` | `useLocale` → content (URL path) | Content | 0 | 0 | — | no |
| web/routes/report-detail.tsx | `meta` | `translator(locale)` → content | Content | 4 | 0 | `feedLink` | no |
| web/routes/report-latest.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/report-latest.tsx | `ReportLatestPage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/report-latest.tsx | `meta` | `translator(locale)` → content | Content | 3 | 0 | `feedLink` | no |
| web/routes/search-busy.tsx | `SearchBusy` | `useT` → UI | UI | 9 | 0 | — | no |
| web/routes/search-busy.tsx | `meta` | `translator(locale)` → content | Content | 1 | 0 | — | no |
| web/routes/starred.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/starred.tsx | `StarredPage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 23 | 0 | `apiIn`, `fetch` | yes |
| web/routes/starred.tsx | `meta` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/routes/starred.tsx | `reportText` | none (helper receives a translator, or uses `L` phrases) | UI (translator passed in from useT) | 7 | 0 | — | no |
| web/routes/stories.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/stories.tsx | `StoriesArchivePage` | `useT` → UI | UI | 10 | 0 | — | no |
| web/routes/stories.tsx | `StoryArchiveCard` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 5 | 0 | — | no |
| web/routes/stories.tsx | `meta` | `translator(locale)` → content | Content | 5 | 0 | — | no |
| web/routes/story.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/story.tsx | `StoryPage` | `useT` → UI; `useContentT` → content; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 51 | 5 | — | no |
| web/routes/story.tsx | `TimelineRow` | `useT` → UI | UI | 2 | 0 | — | no |
| web/routes/story.tsx | `meta` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/routes/topic.tsx | `TopicRoute` | `useT` → UI; `useContentT` → content; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 13 | 1 | — | no |
| web/routes/topic.tsx | `description` | `translator(locale)` → content | Content | 2 | 0 | — | no |
| web/routes/topic.tsx | `meta` | `translator(locale)` → content | Content | 6 | 0 | — | no |
| web/routes/topics.tsx | `(module)` | none (helper receives a translator, or uses `L` phrases) | no translator (L phrases or helpers only) | 0 | 0 | — | no |
| web/routes/topics.tsx | `TopicCard` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 2 | 0 | — | no |
| web/routes/topics.tsx | `TopicsPage` | `useT` → UI; `useLocale` → content (URL path) | Mixed: UI strings + content locale (URL/data) | 3 | 0 | — | no |
| web/routes/topics.tsx | `meta` | `translator(locale)` → content | Content | 5 | 0 | `localizePath` | no |

## Mutating components

These components issue a mutating request. Their locale inputs are listed in the table; none sends an interface translation.

- `web/features/feed/Timeline.tsx` `Timeline` — content locale reaches: —
- `web/features/item/PosterSheet.tsx` `PosterSheet` — content locale reaches: —
- `web/features/report/ReportNav.tsx` `ArchiveSection` — content locale reaches: `apiIn`, `fetch`, `localizePath`
- `web/routes/agent.tsx` `AgentPage` — content locale reaches: `localizePath`
- `web/routes/feedback.tsx` `FeedbackPage` — content locale reaches: —
- `web/routes/item.tsx` `ItemView` — content locale reaches: `localizePath`
- `web/routes/starred.tsx` `StarredPage` — content locale reaches: `apiIn`, `fetch`

## Limits of the audit

- The sink list is a name heuristic. A UI translation passed through an unlisted helper would not be seen by the test; the review covered the helper names found in the code, and the regression test's positive control documents what is detected.
- Translators passed as parameters are classified by their call site, checked by hand (six helpers: `stagesOf`, `reportText`, `kindName`, `labelOf`, `developmentsLabel`, `figure`).
- Known gap for the translation review: `BackLink` builds `Back to ${…}` from a dynamic name. The composed English is not a dictionary key, so the Russian interface shows it in English. See `_bmad-output/ui-russian-review-package.md`.

