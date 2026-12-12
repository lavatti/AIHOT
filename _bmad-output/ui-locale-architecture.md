# UI Localization Architecture (AIHOT fork)

Status: **architecture finalized, no implementation.** Implementation is not authorized until the owner approves the scope in section 9.
Repository: `lavatti/AIHOT`. Verified state: section 1. Source references are `file:line` and were checked against the working tree on `feature/ui-locale-separation`.

## 1. Verified repository and branch state

Checked before writing this document:

| Item | Verified value |
|---|---|
| Current branch | `feature/ui-locale-separation` |
| Working tree | clean (no changed or untracked files), no stash |
| `feature/ui-locale-separation` | `638eca7`, contains `638eca7` (no extra commits) |
| `develop` (origin) | `638eca7` (merge of PR #1) |
| PR #1 | `MERGED`, merge commit `638eca7` |
| `main` (origin) | `4b38469` (unchanged) |
| `upstream/main` | `4b38469` (unchanged; remote `upstream` still points to `KKKKhazix/AIHOT`) |
| `feature/test-infrastructure` (origin) | `9373d10` (kept, not deleted) |

Result: the actual state matches the reported state. No discrepancy was found.

Baseline behaviour of the local test stack on this commit (captured with `scripts/test-stack.sh up`, then stopped with volumes kept):

| Request | Result |
|---|---|
| `GET /` | 200, `<html lang="zh-CN">`, `Cache-Control: public, max-age=60, s-maxage=60, must-revalidate`, `Vary: Accept-Encoding` |
| `GET /all` | 200, same caching headers |
| `GET /en`, `/en/`, `/en/all`, `/en/items/x`, `/en/feed.xml` | 404, `Cache-Control: private, no-store` |
| `GET /feed.xml` | 200, `public, max-age=300, s-maxage=300` |
| `GET /sitemap.xml` | 200, `public, max-age=0, s-maxage=299` |
| `GET /api/health` | 200, `no-store` |

The `/en/…` 404 is current behaviour on this fork because `ENGLISH = null` (`site/site.ts:8`). It must be preserved (section 6.2).

## 2. Chinese functionality: UI or content

The owner requires Chinese support to remain. The current code mixes Chinese in two categories. Classification:

| Category | Examples in code | Where | Rule |
|---|---|---|---|
| **UI Chinese** (interface text written in Chinese) | `t("回到顶部", "Back to top")` in `components/shell/Chrome.tsx`; menu labels `更多`, `外观`, `字体`, `语言` in `MoreMenu.tsx`; `aria-label="主导航"` | components, `t(zh, en)` calls | Follows **UI Locale**. Selecting 中文 in UI settings shows these strings. |
| **Content Chinese** (articles and editorial text) | `item.body.zh`, `zhKind`, `bodyLanguage`, Chinese titles and summaries from sources, Chinese prompts in `industry/prompts/` | data from API, `features/item/ArticleBody.tsx` | Follows **Content Locale** (URL and content rules). Not affected by UI settings. |
| **Chinese site identity** | `SITE.locale = "zh-CN"` (`site/site.ts:58`), default `html lang` | `root.tsx:51`, `entry.server.tsx:63` | Content metadata. Stays as is. |
| **Chinese data markers** | `zh("…")` helper for text that is data, not reader text (`packages/contracts/src/i18n.ts`) | matching, storage, feeds | Not localized. Must not be changed. |
| **Generation Chinese** | prompts, `site/models.ts` | `industry/`, `site/` | Generation Locale. Not changed. |

Mixed cases that need a per-call decision during implementation (count to be measured):

- Labels that name the content variant, such as `正文 · 原文` / `Full text · original` (`features/item/…`, `routes/item.tsx:249`). These describe content, so they follow Content Locale.
- Buttons and copy-feedback inside the article body, such as code-copy labels: `ArticleBody.tsx:27` and `:130` call `translator(locale)` with the **content** locale. These are interface actions and must move to UI Locale. This is the only pattern where the existing code uses content locale for interface text.

Rule of thumb: text that **acts or navigates** (buttons, menus, status, errors, labels for controls) is UI. Text that **names or describes the content** (edition, language, date of a publication) is Content.

Compatibility: with UI Locale `zh`, every `t(zh, en)` returns the first argument exactly as today. Existing Chinese strings are not edited, moved or removed.

## 3. The three dimensions

| Dimension | Meaning | Source of truth | Changed by | Must never trigger |
|---|---|---|---|---|
| **UI Locale** | menus, buttons, labels, status text | `localStorage["aihot-ui-locale"]`, values `en \| ru \| zh`, default `en` | "语言" row in 更多 (`MoreMenu.tsx`) | URL change, navigation, network request, LLM, Embeddings, `content.english-demand`, translation |
| **Content Locale** | which articles are shown and in which language | URL (`/en/…` is the English edition, otherwise Chinese); `ENGLISH` decides whether the English edition exists (`site/site.ts:8`) | the address only | any UI Locale change |
| **Generation Locale** | language of AI-written text | `industry/prompts/*`, `site/models.ts` | repository configuration only | any reader action, UI Locale included |

Type-level separation (proposed):

- `ContentLocale = "zh" | "en"`: the existing `Locale` type in `packages/contracts/src/i18n.ts:14`. Unchanged.
- `UiLocale = "en" | "ru" | "zh"`: new type, separate module.

The two types are not interchangeable. Content functions accept `ContentLocale` only; UI functions accept `UiLocale` only. TypeScript then rejects accidental coupling.

## 4. Persistence and state

### 4.1 Storage

- Key: `aihot-ui-locale`. No conflict: the key is not used anywhere in the repository (checked).
- Values: `en`, `ru`, `zh`. Missing or unknown value → `en`.
- Storage access goes through `apps/web/app/lib/browser-storage.ts` (`readRaw`, `writeRaw`). This is required by the architecture test "web browser storage goes through lib/browser-storage.ts" (`tests/architecture.test.ts`). Direct `localStorage` access is forbidden outside the listed exceptions.
- No cookie. No `Accept-Language` reading for UI. `navigator.languages` is used only by `EnglishHint` and stays so.
- Cross-tab updates use the existing `isLocalStorageEvent` filter in `browser-storage.ts`.

### 4.2 Client state

- `apps/web/app/lib/ui-locale.ts` exposes `useUiLocale()` and `setUiLocale(locale)`.
- Implemented with `useSyncExternalStore`. The `getServerSnapshot` returns `"en"`. This keeps the server render and the first client render identical, so React hydration does not mismatch.
- `setUiLocale` writes to storage and notifies subscribers. It does not navigate, does not call `fetch`, and does not re-run route loaders (`shouldRevalidate` is already `() => false` in `root.tsx`).

## 5. SSR, hydration and HTML language

### 5.1 SSR and first render

- Server HTML always renders English UI, because `localStorage` does not exist on the server.
- The HTML bytes for a given URL are identical for every reader. This is what keeps the public HTML cache correct (section 6.3).
- After hydration, the client applies the stored UI locale. A Russian or Chinese reader sees a short English-to-selected transition on first load. This is accepted (owner decision 3.3).

### 5.2 Pre-hydration improvement (investigated)

The codebase already has a pre-hydration pattern: `APPEARANCE_BOOT_SCRIPT` (`apps/web/app/lib/local-state.ts:337`) is an inline script in the `<head>` (`root.tsx:59`). It reads `localStorage` before first paint and sets `data-font` and `data-theme` on `<html>`.

Applying the same pattern to UI locale can set an attribute (for example `data-ui-locale`) before paint. It cannot swap text: the text is already in the server HTML, and changing it without a second copy of each string needs CSS tricks that double the markup. Doubling the markup is rejected because it increases page size for every reader.

Conclusion: a boot script gives no visible text improvement. It is an optional later improvement, useful only for font or attribute-driven styles. Not part of phase 1.

Allowed storage exception: if a boot script is ever added for UI locale, it must be added to the exception list in `tests/architecture.test.ts` next to `APPEARANCE_BOOT_SCRIPT`, which lives in `local-state.ts`.

### 5.3 `lang` attributes

| Element | Attribute | Source | Current code | Change |
|---|---|---|---|---|
| `<html>` | `lang` | **Content** | `root.tsx:51`: `locale === "en" ? "en" : SITE.locale`, where `locale = useLocale()` (URL) | none. Stays content-based. |
| App shell `div` (interface container) | `lang` | **UI** | none | add `lang={uiLocale}` on the shell `div` at `root.tsx:98`. Server value `en`. Client updates after hydration. |
| Article body container | `lang` | **Content**, the active body language | none. `ArticleBody` renders `<div className="prose" … dangerouslySetInnerHTML>` (`ArticleBody.tsx:186`) | add `lang` from `item.bodyLanguage` (`routes/item.tsx:213`), passed as a prop to `ArticleBody` (call site `item.tsx:525`). |
| Quoted post blocks | `lang` | **Content** | none (`QuotedPost.tsx:31`, `:39`) | add `lang` matching the quoted text's language. |

Why `html lang` stays content-based: search engines and screen readers use it to decide how to read the main document. Changing it to UI language would mark Chinese articles as English. This matches the owner requirement 4.1 and the existing SEO behaviour.

Trade-off: an English interface on a Chinese page has `<html lang="zh-CN">`. The interface container's `lang="en"` corrects this for assistive technology on the chrome parts. Test 14–15 cover it.

Hydration rule: the `lang` on the shell must be the same value on server and first client render (`en`), and then change after mount. A React warning would appear only if the server rendered a different value, which the design prevents.

## 6. SEO and CDN impact

### 6.1 Requirements that must hold

| Item | Requirement | How the design preserves it |
|---|---|---|
| Canonical URLs | unchanged | canonicals come from URL and content rules (`http-policy.ts`, `reader-pages.ts`). UI state is not read. |
| Sitemap | unchanged | `packages/backend/src/publication/sitemap.ts` reads content, not UI. |
| RSS and feeds | unchanged | `apps/api/src/routes/feeds.ts`, `packages/backend/src/publication/feeds.ts`. |
| Content route semantics | unchanged | `/en/` keeps its meaning. `localeOf()` (`contracts/src/i18n.ts`) is not changed. |
| `html lang` | unchanged | section 5.3. |
| Content language metadata (`og:locale`, JSON-LD `inLanguage`) | unchanged | produced by `translator(localeOf(pathname))`, which stays content-based. |
| Indexing rules | unchanged | `X-Robots-Tag` and meta robots depend on URL and content, not UI. |

### 6.2 Existing `/en/` behaviour

On this fork `/en/…` returns 404 with `private, no-store` (section 1 baseline). The design does not touch `resolveRedirect`, `localizePath` or `hasEnglish`. Test 17 records this baseline.

### 6.3 CDN and public cache

- Public HTML has `Cache-Control: public, max-age=60, s-maxage=60` and `Vary: Accept-Encoding` (`apps/web/app/lib/ssr-cache.server.ts:271-274`). No `Vary: Cookie`.
- The design adds no cookie, no request header, no query parameter and no new response header. Cache keys stay the same.
- The server render depends only on URL and content, so one copy per URL is still correct.

Verification: test 9 compares the HTML and headers of `/` before and after a UI change. They must be byte-identical and carry the same headers.

## 7. Translation strategy

### 7.1 Facts measured in the code

| Measure | Count | Note |
|---|---|---|
| `t(` call occurrences in `apps/web/app` | 941 | includes non-translation uses |
| Single-line `t("zh", "en")` calls with two double-quoted literals | 561 | the earlier report's "726" was not verified and is withdrawn |
| `useT()` | 123 | component call sites |
| `useLocale()` | 70 | URL-based content locale |
| `translator(` | 47 | mostly content and meta; some interface (`ArticleBody.tsx:27`, `:130`) |
| `t(…)` with JSX first argument | present | `features/agent/panels.tsx:212` |
| `t(…)` with template-string argument | present | `features/agent/panels.tsx:256` |

Some arguments are not plain strings. The translation mechanism must handle that.

The `Translate` type is generic (`packages/contracts/src/i18n.ts`): `<T>(zh: T, en: T): T`, so JSX and template arguments are accepted and return the same type.

### 7.2 Options compared

| Criterion | 1. Keep `t(zh, en)`, add a third argument `t(zh, en, ru)` | 2. English source string as dictionary key | 3. Stable semantic keys (`menu.language`) |
|---|---|---|---|
| Call-site migration | all ~561 literal calls and any JSX/template calls must add a third argument | none for literal calls; non-literal calls stay English until migrated | all calls must be rewritten to keys |
| Type safety | strong: missing third argument is a type error | weak: keys checked by a CI validator, not the compiler | strong if keys are typed from a single file |
| Compatibility with existing `zh` path | preserved | preserved (zh path does not read the dictionary) | preserved only after migration |
| Upstream merge conflicts | high: every changed line in upstream-owned files conflicts | low: only `contracts/src/i18n.ts` changes, plus a new dictionary file | very high: all touched files conflict |
| Readability of the dictionary | Russian lives next to each call (good review locality) | dictionary reads as English → Russian (familiar) | keys hide meaning; needs a reference file |
| Drift when English changes | not possible (same line) | changing the English text silently orphans the Russian entry; validator must flag it | none |
| Identical English text with different meanings | not possible | possible; needs a context suffix or a separate key | none |
| Non-literal arguments (JSX, templates) | added explicitly per call | cannot be looked up; remain English until rewritten | rewritten as keys |
| Runtime cost | none | one object lookup per call | one object lookup per call |
| Fit with "English is the source language" | yes | yes, directly | yes |

### 7.3 Recommendation: option 2, with four constraints

Use English source strings as dictionary keys, in a dictionary of Russian strings. Constraints:

1. **Literal arguments only.** Lookup is done only when the English argument is a string literal (or a plain string). JSX and template arguments stay in English. They are listed in a migration backlog and converted one by one later.
2. **Exact match after normalization.** A key is the English literal exactly as written, with whitespace collapsed. No fuzzy matching.
3. **Duplicates are errors.** The validator (section 7.4) fails on a key that appears twice, and on English text that maps to two different Russian strings.
4. **Context is explicit.** When the same English word needs two Russian meanings, the call site uses a distinct English string (for example `"Back"` for navigation and `"Back to top"` for scroll). No context parameter is added to `t`.

Why option 2: it adds no change to the 561 literal calls, which are the upstream-owned lines most likely to conflict. It keeps English as the source language without new key names. Its weakness (drift) is caught by the validator, and its non-literal limitation is explicit.

Why not option 3 now: it is the best long-term design for stable keys, but it requires rewriting roughly 561 literal calls plus JSX and template calls, which conflicts with every upstream change to those files. It can be adopted later for new modules only, without changing the existing calls.

Why not option 1: it requires the same mass edit as option 3 and changes the `Translate` signature used across the codebase.

### 7.4 Dictionary location and validation

Proposed files:

- `packages/contracts/src/ui-locale.ts`: `UiLocale` type, `UI_LOCALES`, `DEFAULT_UI_LOCALE = "en"`, `parseUiLocale(value: unknown): UiLocale` (unknown values → `en`).
- `packages/contracts/src/ui-ru.ts`: `export const RU: Readonly<Record<string, string>> = { … }`, typed as a plain record. Starts with the chrome entries only. Full dictionary is not part of this task.

Validation (runs in the existing `tests/*.test.ts` glob, so it executes in the backend CI job; uses `@babel/parser`, which the architecture tests already use):

| Check | Failure condition |
|---|---|
| Missing Russian | an English literal in an interface-scope file has no `RU` entry. Enforced through a **baseline file** that lists current gaps. New gaps fail; removing a gap from the baseline is required when a translation is added. This makes coverage grow monotonically. |
| Missing English source | a `t(zh, en)` call has an empty or non-literal English argument where a literal is expected. (Already partly enforced by the type and by `webTextViolations`.) |
| Invalid keys | empty key, key with leading or trailing whitespace, key containing newline |
| Duplicate keys | the same key twice in `ui-ru.ts` |
| Stale keys | a key in `RU` with no matching `t()` literal in web sources. Fails, to keep the dictionary honest. |
| Unsupported locale identifiers | any locale string passed to `parseUiLocale` or the dictionary other than `en`, `ru`, `zh`; the dictionary must contain only `ru` entries |
| Accidental Chinese deletion | a snapshot of all Chinese `t()` first-argument literals (`tests/fixtures/zh-literals.json`). Removal fails the test. Changing the snapshot requires an explicit update in the same commit, so the reviewer sees it. |

The validator does not call any external translation service. It is deterministic and runs offline.

## 8. Chinese compatibility analysis

- `t(zh, en)` with UI `zh` returns the existing Chinese text. The zh path does not read `RU`.
- The `zh` UI option stays in the "语言" row of 更多 (`MoreMenu.tsx:109`), labelled `中文`.
- `EnglishHint` (`components/shell/EnglishHint.tsx`) suggests the English edition to Chinese readers on Chinese pages. It is content-related and unaffected. Its `dismissEnglishHint` also stays.
- `LanguageSwitch` today switches Content Locale by URL. It only renders when `ENGLISH !== null`, which is false on this fork, so no live control is removed by this design. See section 9 for the required decision before `ENGLISH` is ever enabled.
- Existing Chinese-language tests (12 web test files contain Chinese text; 7 assert Chinese chrome by name or role) need the fixture `aihot-ui-locale = zh` where they check Chinese interface. Their assertions are unchanged.
- `CHINESE_ONLY` exemptions in `tests/web-text.ts` (admin, terms, privacy, legacy module) are unaffected.

## 9. Exact file-change plan

Each entry: why, responsibility, risk to content localization, SSR/cache/SEO/upstream risk.

### 9.1 New files

| File | Responsibility | Content risk | SSR/cache/SEO/upstream risk |
|---|---|---|---|
| `packages/contracts/src/ui-locale.ts` | `UiLocale` type, supported list, default, `parseUiLocale` | none (separate type from `Locale`) | none; contracts package is shared, add only |
| `packages/contracts/src/ui-ru.ts` | Russian chrome dictionary, `RU` record | none | none; new file, no upstream lines |
| `apps/web/app/lib/ui-locale.ts` | storage-backed store, `useUiLocale`, `setUiLocale`, `useSyncExternalStore` | none | SSR-safe via server snapshot; uses `browser-storage.ts` |
| `scripts/check-i18n.ts` or `tests/i18n.test.ts` | validator (section 7.4) | none | runs in CI backend job; no external calls |
| `tests/fixtures/zh-literals.json` | Chinese literal snapshot | none | prevents accidental deletion |
| `tests/i18n-ru-baseline.json` | current missing-Russian list | none | ensures coverage only grows |
| `apps/web/tests/ui-locale.test.ts` | browser behaviour tests (section 10) | none | web CI job |

### 9.2 Changed files

| File | Why it must change | Responsibility after change | Content risk | SSR/cache/SEO/upstream risk |
|---|---|---|---|---|
| `packages/contracts/src/i18n.ts` | add a UI translator that handles `ru` lookup; keep `translator(locale: Locale)` for content unchanged | content translator unchanged; new `uiTranslator(uiLocale)` | low: content path must stay byte-identical | upstream file, change small and additive |
| `apps/web/app/lib/i18n.ts` | `useT()` switches to `uiTranslator(useUiLocale())`; `useLocale()` stays content-based (no rename, to limit churn) | interface translator hook | medium: 123 call sites inherit the change; audit needed (section 9.3) | upstream file; edit is one function |
| `apps/web/app/lib/local-state.ts` | add `KEYS.uiLocale = "aihot-ui-locale"` | key registry | none | upstream file, one line |
| `apps/web/app/components/shell/LanguageSwitch.tsx` | reuse component for UI selection: options `en`, `ru`, `zh`, buttons call `setUiLocale`; remove navigation for UI mode | interface language control | none (content link behaviour is not used while `ENGLISH` is null) | upstream file; keep structure and classes |
| `apps/web/app/components/shell/MoreMenu.tsx` | show the 语言 row always (currently `{ENGLISH && …}` at line 109) | menu layout | none | upstream file; visual placement unchanged, check mobile and desktop |
| `apps/web/app/root.tsx` | add `lang={uiLocale}` on the shell `div` at line 98 | interface container language | none | upstream file, one attribute |
| `apps/web/app/features/item/ArticleBody.tsx` | accept `lang` prop; set `lang` on the article container; code-copy labels use `uiTranslator` (not `translator(locale)`) | content container language and interface labels | medium | upstream file |
| `apps/web/app/routes/item.tsx` | pass `item.bodyLanguage` to `ArticleBody` (line 525) | passes content language | low | upstream file, one prop |
| `apps/web/app/features/item/QuotedPost.tsx` | add `lang` to quoted text containers | content language | low | upstream file |
| `apps/web/tests/*.ts` (7 files with Chinese chrome assertions) | fixture sets UI locale to `zh` where Chinese interface is asserted | test fixtures only | none | upstream tests; changes are fixtures, not assertions |
| `tests/architecture.test.ts` | allow-list entry only if a boot script is added (not in phase 1) | none | none | not needed in phase 1 |

Total for phase 1 (interface switch with English default, no Russian text): 4 new source files, 9 changed source files, 7 test fixture changes.

Russian chrome content (the dictionary entries) is a separate follow-up, not part of the structural change.

### 9.3 Audit required before implementation

- Every `useT()` call (123): classify as UI, Content-describing, or Meta. Content-describing and meta calls keep a content translator. This audit decides the real size of the change, estimated at 20–30 call sites that need review.
- Every `translator(locale)` call (47): most are meta or content. `ArticleBody.tsx:27/130`, `ItemChrome.tsx:53`, `highlight.ts:30`, `ReportPaper.tsx:509`, `report/format.ts` (8 call sites) need review. Report-format labels for the content edition are Content; buttons and status text are UI.
- Every component that combines `useLocale()` with `fetch` in an effect: `PosterSheet.tsx`, `SearchOverlay.tsx`, `ReportNav.tsx`, `ReadingGroup.tsx`, `Timeline.tsx`, `IntentLink.tsx`. These must keep `useLocale()` (content). If any of them switches to `useUiLocale()`, a UI change would refetch data. Test 11 detects this.
- Shared components used by the admin area (`routes/admin*`, `features/admin/`): admin code does not call `useT()` directly, but if it uses shared UI components that do, the admin would switch to English. Audit and document; admin is owner-only and Chinese-only (`tests/web-text.ts` `CHINESE_ONLY`).

## 10. Paid AI and background isolation

### 10.1 Every path that can start paid or background work

| Path | Trigger | Gate | Affected by UI Locale? |
|---|---|---|---|
| `apps/web/app/features/item/page.server.ts:36` `englishDemandHeaders(request, locale)` | SSR of an item page | `locale` is URL-based content locale (`localeOf(pagePathname)`); returns headers only if `locale === "en"` | no, as long as the call keeps content locale |
| `apps/web/app/lib/api.server.ts:104-116` `englishDemandHeaders` | forwards visitor headers | same | no |
| `apps/api/src/routes/site.ts:142` and `:275` `requestEnglishDemand` | API read of cold English item or story | `apps/api/src/http/english-demand.ts:73` `enabled = ENGLISH !== null && modelCallsEnabled()`; bot filter; cooldowns; daily caps | no |
| `apps/api/src/http/english-demand.ts:76` `enqueue(QUEUES.englishDemand, …)` | enqueue | `enabled()` above | no |
| `packages/backend/src/jobs/content.ts:219` worker handler for `content.english-demand` | queue consumer | `translateEnglishDemand` checks `ENGLISH` and `modelCallsEnabled()` (`editorial/english.ts:609`) | no |
| `apps/worker/src/schedules.ts:36` `content.english` | cron every 5 min | `when: () => ENGLISH !== null` and `translateEnglish()` checks `modelCallsEnabled()` | no |
| `apps/worker/src/schedules.ts:32–35` `content.sweep`, `content.translate` | cron | model gate in each job; not triggered by reading | no |
| `packages/contracts/src/english.ts` `READER_LANGUAGES` | list of editions | derived from `ENGLISH` | no |
| `apps/web/app/components/shell/LanguageSwitch.tsx` (current) | link click | navigates to other URL, triggers SSR of the other edition | **would** change request if reused as content switch; in UI mode it must not navigate (section 9.2) |
| `apps/web/app/lib/api.server.ts` API calls with `apiIn(…, locale)` | SSR and client loaders | URL locale | no |
| LLM and Embeddings in worker (`events.*`, `content.sweep`, `content.translate`) | queue jobs | `MODEL_CALLS_ENABLED`; not reachable from web or API read path | no. Verified: no import of `providers/llm`, `providers/embeddings`, `paidRequest` in `apps/api/src` or `apps/web/app` (only a comment at `english-demand.ts:3`). |
| Jina and Dajiala | queue jobs and sources | keys `JINA_API_KEY`, `DAJIALA_KEY` | no |

### 10.2 Guarantee, and how it is tested

The design guarantees that a UI change does not reach any row above, because:

1. `setUiLocale` writes only to browser storage and notifies React subscribers. It has no network call and no URL change.
2. No server route receives the UI locale. Verified by test 11 (no request is sent) and by a grep-style test that fails if `aihot-ui-locale` or `useUiLocale` appears in `apps/api/src` or `packages/backend/src`.
3. Server-side paid paths read only URL-based content locale and the environment gates.

Tests 6, 7 and 11 provide the behavioural evidence. They must run with `MODEL_CALLS_ENABLED=true` and a provider stub that counts calls, so the claim is tested in the strongest configuration, not assumed.

## 11. Complete test matrix

Layers: **U** unit (node test, no browser), **C** component or render test (react-dom/server or Playwright component), **I** integration (backend test with PostgreSQL and pg-boss), **B** browser (Playwright, `apps/web/tests`), **CI** (workflow or script check).

| # | Requirement | Layer | Test description (planned) | Where |
|---|---|---|---|---|
| 1 | English is default UI | U, B | empty storage → `useUiLocale() === "en"`; first page shows English menu labels | `ui-locale.test.ts` |
| 2 | Russian selectable in 更多 | B | open 更多, choose Русский, Russian labels appear | `ui-locale.test.ts` |
| 3 | Selection persists after reload | B | reload page; still Russian; storage value `ru` | `ui-locale.test.ts` |
| 4 | English restores English | B | choose English after Russian; English labels return | `ui-locale.test.ts` |
| 5 | Chinese compatibility | B, U | UI `zh` shows existing Chinese strings; the seven existing Chinese-chrome tests pass with fixture `zh` | existing tests + `ui-locale.test.ts` |
| 6 | URL unchanged on UI switch | B | URL, query and hash before and after the switch are identical | `ui-locale.test.ts` |
| 7 | Content Locale unchanged | B | on `/items/x` and `/`, article body language and `html lang` unchanged after switch | `ui-locale.test.ts` |
| 8 | Generation Locale unchanged | U, CI | grep-style test: `industry/prompts` and `site/models.ts` do not import `ui-locale` | `tests/i18n.test.ts` |
| 9 | No `content.english-demand` on UI switch | I | enqueue counter (`pgboss.job` for `content.english-demand`) before and after UI switch, `ENGLISH` on in the test fixture, `MODEL_CALLS_ENABLED=true` | backend `tests/*.test.ts` |
| 10 | Zero LLM and Embeddings calls on UI switch | I | provider stubs for LLM and embeddings count calls; UI switch performed in a browser against the stack; counters stay 0 | backend test with stubbed providers + B |
| 11 | No network request for locale change | B | Playwright request log recorded around the switch: zero requests to `/api/`, zero document requests | `ui-locale.test.ts` |
| 12 | SSR renders English defaults | B, U | `curl`-style render of `/` returns English shell labels and `lang="en"` on the shell | backend test renders page HTML |
| 13 | No hydration mismatch | B | listen for `console.error` containing "Hydration" or "did not match" on load with each stored value | `ui-locale.test.ts` |
| 14 | `html lang` consistent with content | B | `/` → `html[lang="zh-CN"]`; `/en/…` (if served) keeps current value | `ui-locale.test.ts` |
| 15 | UI and article containers expose language | B | shell has `lang` equal to UI locale; article body has `lang` from `bodyLanguage`; quoted posts have `lang` | `ui-locale.test.ts` |
| 16 | Canonical, sitemap, feeds unchanged | I | snapshot of `sitemap.xml`, `feed.xml`, canonical link tags before and after UI switch code change | backend snapshot test |
| 17 | `/en/` behaviour unchanged | I | status codes and headers for `/en`, `/en/`, `/en/all`, `/en/items/x`, `/en/feed.xml` match the section 1 baseline | backend test |
| 18 | Missing translations detected | U, CI | validator fails on a new missing entry not in baseline | `tests/i18n.test.ts` |
| 19 | Chinese literals not removed silently | U, CI | removing a Chinese literal from a `t()` call fails snapshot test | `tests/i18n.test.ts` |
| 20 | Existing tests remain valid | CI | full `npm test` and `npm run test:web` pass; changed fixtures are the only edits | CI |

Additional tests:

- Public HTML byte-equality and header equality for `/` before and after UI change (section 6.3). Layer I+B.
- Cross-tab sync: change in one tab updates the other via storage event filtered by `browser-storage.ts`. Layer B.
- Invalid stored value (`"fr"`) falls back to `en` without error. Layer U.

Layer summary: about 9 unit tests, 6 component tests, 4 integration tests, 9 browser tests, and 3 CI checks. These are planned and not implemented. No pass result is claimed.

## 12. Risks, limitations and migration sequence

### 12.1 Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Default English changes every interface string for existing Chinese readers | expected, owner-approved | release note; Chinese option always visible |
| Search engines see English interface on Chinese pages | SEO text in UI labels is English | meta and titles stay content-based; test 16 |
| Shared UI components used in content context switch language | content-describing labels change | per-call audit (section 9.3) |
| `useT` call-site audit is large (123) | schedule risk | split into commits by feature area |
| Fetch effects using `useLocale()` could be switched to UI locale by mistake | paid or network work on UI switch | test 11 and code review rule: fetch effects keep `useLocale()` |
| Russian flash on first load | visible short English | accepted; no cookie or server change to remove it |
| Dictionary keyed by English text drifts | Russian entries orphaned | validator stale-key check |
| Non-literal `t()` arguments remain English | some text stays English in Russian | migration backlog; list produced by validator |
| `LanguageSwitch` content mode becomes unavailable as UI control | content edition switch absent when `ENGLISH` turns on | owner decision required before enabling `ENGLISH` (section 13) |
| Upstream conflicts in changed files | merge effort | small edits, separate commits, sync frequently (per the previous upstream workflow) |
| Chinese tests depend on default UI | failing tests | fixture change only |
| `html lang` mismatch with UI | assistive technology confusion | container-level `lang` (section 5.3) |

### 12.2 Migration sequence (each step a separate reviewed commit)

1. **Baseline capture.** Add the Chinese literal snapshot, the missing-Russian baseline (empty), and HTTP header snapshots for the section 1 paths. No behaviour change.
2. **Contracts.** Add `ui-locale.ts`, `ui-ru.ts` (empty record), `uiTranslator` in `i18n.ts`. Unit tests for parsing and lookup.
3. **Validator.** Add `tests/i18n.test.ts` with all checks in section 7.4. Baseline lists current gaps.
4. **Store.** Add `apps/web/app/lib/ui-locale.ts` and `KEYS.uiLocale`. No consumer yet. Browser tests for storage and no-network.
5. **Switch `useT`.** Change `useT()` to UI locale. Audit `useT` call sites (section 9.3). Update the seven test fixtures. Default becomes English.
6. **Content-describing call sites.** Move `translator(locale)` interface uses to UI, keep content ones. Pass `bodyLanguage` to `ArticleBody`.
7. **Language control.** Update `LanguageSwitch` UI mode and the `MoreMenu` gate. Browser tests 2–4.
8. **Language attributes.** Add `lang` on shell, article body and quoted posts. Tests 14–15.
9. **Paid-path proof.** Integration tests 9, 10, 16, 17 and the public HTML equality test.
10. **Russian chrome.** Separate follow-up: fill `ui-ru.ts` in batches, baseline shrinks each time.

Each step is independently revertible. Steps 1–4 change no visible behaviour.

## 13. Explicit list of files and functionality that must not change

Must not change in this work:

- `site/site.ts` (`ENGLISH = null`), and the `ENGLISH` mechanism itself.
- `apps/worker/src/schedules.ts` (all schedules, including `content.english`, `content.translate`, `content.sweep`).
- `packages/backend/src/editorial/english.ts`, `packages/backend/src/jobs/content.ts`, `apps/api/src/http/english-demand.ts`.
- `apps/web/app/features/item/page.server.ts` `englishDemandHeaders` call, `apps/web/app/lib/api.server.ts` header forwarding.
- Route semantics of `/en/…`, `resolveRedirect`, `localizePath`, `hasEnglish`, `counterpart` (`apps/web/app/lib/i18n.ts`).
- `localeOf()` and `Locale` type in `packages/contracts/src/i18n.ts`.
- `ssr-cache.server.ts` headers and cache keys; no `Vary` change; no cookie.
- Sitemap, feeds, canonical logic, JSON-LD and `og:locale` producers.
- `industry/prompts/*`, `site/models.ts`, generation Locale and any prompt text.
- Collection, `COLLECT_ENABLED`, `MODEL_CALLS_ENABLED`, all provider configuration.
- All `.env.example` variable names. No new environment variable is needed for this feature.
- The existing 561 literal `t(zh, en)` call sites (no mass migration).
- Admin UI and `CHINESE_ONLY` exemptions.
- Upstream remote, `main`, deployment files, ASUSTOR and NAS.

Explicitly out of scope: Russian dictionary contents, the full `t()` migration, prompt changes, `ENGLISH` activation, and production configuration.

## 14. Required owner decisions (not re-opened from task 7)

Technical items the owner should acknowledge before implementation begins. These are not policy questions already answered:

1. **Content edition control.** If `ENGLISH` is enabled later, the existing content-edition links need their own control. Recommendation: a separate row in 更多, not the UI selector. Needed before any `ENGLISH` change.
2. **Admin pages under English default.** Admin is Chinese-only. Confirm that admin pages should be pinned to `zh` regardless of stored UI locale (the audit in section 9.3 decides whether this is needed).

## 15. Language-aware typography (TASK 8 addendum)

Status: investigated and designed. **No font, CSS, or test was changed.** Implementation requires owner approval of section 15.8.

### 15.1 Existing font controls (inspected, unchanged)

- The only reader font control is the **字体 / Font** row in 更多 (`apps/web/app/components/shell/MoreMenu.tsx:100-102`), rendered by `FontSelect.tsx`. It offers two options: 网站字体 / Site font (`system`) and 浏览器字体 / Browser font (`browser`).
- Storage: key `aihot-font` (`local-state.ts:14`). A missing value or `system` means site font; `browser` means browser font. Read and written through `getFontPreference` / `setFontPreference` (`local-state.ts:254-260`), which use `browser-storage.ts`.
- Pre-paint application: `APPEARANCE_BOOT_SCRIPT` (`local-state.ts:337`) sets `data-font` on `<html>` before first paint. Cross-tab sync is at `local-state.ts:330-332`. The preference is part of the backup bundle (`local-state.ts:397`, `:435`, `:489`).
- CSS effect: `app.css:17-18` makes `[data-font="browser"]` set the root family to `initial` and body and `.font-sans` to `inherit`.
- **Font size: no reader control exists.** Sizes are fixed design tokens (`--text-ui-*` in `app.css`), enforced by `tests/font-size.ts`. The addendum's "preserve font size" requirement is therefore met by not touching sizes. No size preference is added.
- **Font family: no reader selector beyond site/browser.** No new family selector is introduced.
- Existing tests that cover this behaviour: `apps/web/tests/local-state.test.ts:131` (boot script with saved browser font, invalid and denied storage), `:145` (font choice survives version-1 backups), and `tests/architecture.test.ts:484` (design-scale font sizes). These were reviewed, not run in this task.

### 15.2 Existing families and glyph coverage

- `--font-sans` (`app.css:26`): `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif`. It is applied to `body` (`app.css:312`). `--font-mono` (`app.css:27`) is used for code.
- No `@font-face` rule exists in `apps/web/app` (counted: 0). No web-font file is loaded at runtime, and no remote font service is used.
- The `font-sans` Tailwind utility appears 4 times across `apps/web/app`, `modules`, and `site`. One is the Nameplate SVG (`features/report/Nameplate.tsx:46`), one is the browser-font override, and the rest must be audited before implementation.
- Font files in the repository: `assets/og-fonts/noto-sans-sc-400.ttf` (3.5 MB) and `noto-sans-sc-700.ttf` (3.6 MB). They are subsets of Noto Sans SC, used only by satori-rendered OG share images (`packages/backend/src/media/og.ts`). The web page does not use them.
- Glyph coverage, measured with fontTools on both OG files (7,575 glyphs each): Latin 28/28, Cyrillic 54/54 (includes Ёё, the full upper and lower alphabet, and em dash), CJK 14/14. This is a sample-based check, not an exhaustive Unicode check.
- System font resolution, measured in a clean `node:24-trixie`-based Debian container with `fonts-noto-core` and `fonts-noto-cjk` installed: `fc-match system-ui` resolves to Noto Sans. 209 families are installed, including Cyrillic- and CJK-capable families.
- **Not measured:** the test image itself. Its Dockerfile base installs only `postgresql-client` and `ca-certificates` (`Dockerfile`, lines 6-8), so the browser fonts come from Playwright's own OS packages at runtime. The AIHOT `playwright-core` (1.61.1) was not inspected. A search found `playwright-core` in an unrelated project, and its Debian list names `fonts-cyrillic`, `fonts-liberation`, `fonts-freefont-ttf`, `fonts-ipafont-gothic`, `fonts-wqy-zenhei`, `fonts-noto-color-emoji`, `fonts-scalable`, `fonts-tlwg-loma-otf`, and `fonts-unifont`. That list is indicative only and must be confirmed against the AIHOT version before any claim about the test image. Also not measured: macOS, Windows, Android, and iOS.

### 15.3 Language-to-stack mapping (proposed)

Principle: every stack keeps a CJK fallback. Chinese titles and summaries are content, and they render inside the UI shell (list cards, for example), so a Russian UI still needs CJK glyphs. Language changes the order of the Latin and Cyrillic families. It never removes the CJK fallback.

| Scope | Language | Stack | Change from today |
|---|---|---|---|
| Interface (`--font-ui`) | `en` (default) | `var(--font-sans)`, unchanged | none; keeps the current English appearance |
| Interface | `ru` | `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", Arial, "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif` | Cyrillic-capable families placed before the CJK fallbacks. Rendering to be verified on each platform (section 15.6). |
| Interface | `zh` | `var(--font-sans)`, unchanged | none; existing Chinese rendering is kept |
| Article body (`--font-content`) | from `bodyLanguage` (content) | `zh`: unchanged stack. `en`: same as interface `en`. | none |
| Any, with browser font selected | any | browser default (no language stack) | unchanged; the explicit user choice wins |

### 15.4 Mechanism (proposed, not implemented)

- **Attribute, not duplicated state.** `html[data-ui-locale]` is a projection of the existing UI Locale store (section 4), not a second setting. `APPEARANCE_BOOT_SCRIPT` sets it before first paint. Unlike text, a font can be switched before paint, so the boot script gives a real improvement here. The server render has no attribute, so it uses the English default.
- **Why `html` and not the shell.** `Sheet.tsx:172`, `Lightbox.tsx:161`, and `Faces.tsx:96` render through `createPortal` into `body`, outside the shell `div`. A variable set on the shell would not reach them. Variables set on `html` are inherited everywhere, including portals.
- **Root font is not replaced.** `html` only carries custom properties. `body` consumes `--font-ui`, and `.prose` (`ArticleBody.tsx:186`) consumes `--font-content`. Setting `lang` on the article container (section 5.3) therefore selects the article's stack without affecting the interface stack.
- **Browser font mode wins.** The existing `[data-font="browser"]` rules stay. When that mode is active, neither `--font-ui` nor `--font-content` applies, so the browser default is used for both the interface and articles.
- **Sizes are untouched.** `--text-ui-*` tokens and `tests/font-size.ts` are not modified.

Illustrative sketch only (not applied):

```css
:root { --font-ui: var(--font-sans); }
:root[data-ui-locale="ru"] { --font-ui: var(--font-sans-ru); }
body { font-family: var(--font-ui); }   /* was var(--font-sans) at app.css:312 */
.prose { font-family: var(--font-content, var(--font-ui)); }
```

### 15.5 Additional font assets and licensing

- **Phase 1 needs no new font asset.** The existing system stacks, with Cyrillic and CJK fallbacks, cover the three languages on Linux. Other platforms must be verified before this claim is final (section 15.6).
- **Existing OG subset** (`assets/og-fonts/LICENSE`): SIL Open Font License 1.1, Copyright 2014-2021 Adobe, with Reserved Font Name "Source". Embedding, subsetting, and redistribution are allowed with the license notice kept. It must not be sold alone. Using it for page text would add about 3.5 MB per weight, which is rejected for performance. If it is ever needed, it must be re-subset to the required character sets and keep its license file.
- **Remote font services:** not used and not proposed.

### 15.6 Typography test plan (addendum items 1-12)

Layers: **B** browser (Playwright, `apps/web/tests`), **U** unit.

| # | Requirement | Layer | Method |
|---|---|---|---|
| 1 | English UI stack | B | computed `font-family` of `body` equals the `en` stack; CDP `CSS.getPlatformFontsForNode` returns a non-empty platform font for an English sample (Chromium only) |
| 2 | Russian UI, Cyrillic support | B | with `ru` stored, computed stack starts with the `ru` families; CDP reports a platform font for a Cyrillic sample, and the sample is not rendered with a missing-font fallback |
| 3 | Chinese UI, CJK support | B | CDP reports a CJK-capable platform font for a CJK sample under `zh` |
| 4 | Mixed Latin and Cyrillic | B | one element with `Hello, Привет`; CDP platform fonts for the element; screenshot compared against a Linux baseline |
| 5 | Mixed Latin and Chinese | B | one element with `AIHOT 中文资讯`; same method as test 4 |
| 6 | UI change updates interface typography | B | switch in 更多; computed `font-family` of `body` changes; no network request (shared with the locale tests) |
| 7 | UI change preserves font size | B | computed `font-size` of a fixed sample element is identical before and after the switch |
| 8 | Other font preference not reset | B | set `aihot-font=browser`, switch UI locale: `data-font` stays `browser`, language stack not applied, storage value unchanged |
| 9 | Article typography follows Content Locale | B | on an item page with a Chinese body and `ru` UI: `.prose` computed font equals the `zh` content stack; UI change leaves it unchanged |
| 10 | Admin and existing Chinese unchanged | B | admin page and `zh` UI: computed fonts equal a snapshot taken before implementation |
| 11 | Persistence follows existing mechanism | U, B | extend `local-state.test.ts` round trip and backup test; reload keeps `aihot-font` |
| 12 | No missing-glyph rendering | B | CDP platform font check for all sample sets; plus a width heuristic (section 15.6 limitations) |

**Limitations of automated glyph tests.** A computed `font-family` proves the requested list, not glyph availability. `CSS.getPlatformFontsForNode` reports the font actually used for a node's text. It can show that CJK characters fell back to a CJK family, but it does not prove that every code point exists in that face. It is Chromium-only, so WebKit and Firefox are not covered by these checks. The width heuristic compares text widths against a deliberately missing family; it is an approximation and can miss subtle substitutions. Headless Linux fonts are not user fonts, so macOS, Windows, Android, and iOS require a manual device matrix that automation cannot replace.

### 15.7 Results (TASK 8.1)

Status: **implemented in phase 1 as stated in section 17. No font file was added.**

- **A. CSS font stacks** (`apps/web/tests/ui-locale.test.ts`): English keeps the existing system stack; Russian lists `Roboto` first; Chinese keeps the CJK fallbacks; browser font mode keeps the browser's font for `.prose` and `.admin-area`. **Passed.**
- **B. Installed fonts and coverage** (fontconfig, read from font files): every sample character resolves to a font file that covers it. **Passed on this Linux container only.** In this container `Roboto` and `Noto Sans` are not installed and fontconfig substitutes `WenQuanYi Zen Hei`; `Arial` resolves to `Liberation Sans`. This is not evidence of how the stack renders on macOS, Windows, Android or iOS.
- **C. Visual samples**: English, Russian (including Ё/ё), Simplified Chinese, Latin+Cyrillic and Latin+Chinese samples are captured to a temporary directory outside the repository for review. The screenshot is not committed. **Captured; not reviewed by a person.**
- **CDP platform-font report** (`CSS.getPlatformFontsForNode`): returned empty lists in this environment. It is a visible `todo` test, not a pass and not a skip.

### 15.8 Files and owner decisions

Files that would change in the typography phase:

| File | Change |
|---|---|
| `apps/web/app/app.css` | add `--font-ui`, `--font-content`, and the `ru` stack variable; point `body` at `--font-ui` (line 312); add the `.prose` rule |
| `apps/web/app/lib/local-state.ts` | `APPEARANCE_BOOT_SCRIPT` also sets `data-ui-locale` |
| `apps/web/app/lib/ui-locale.ts` (new, section 9.1) | keep `html[data-ui-locale]` in sync after hydration |
| `apps/web/app/features/item/ArticleBody.tsx` | already in section 9.2 for `lang`; no extra font change |
| `apps/web/tests/*` | typography tests 1-12 |

Files that must not change: `MoreMenu.tsx`, `FontSelect.tsx`, `aihot-font` storage and backup format, the `--text-ui-*` size tokens, `tests/font-size.ts`, `assets/og-fonts/*`, and Admin.

Owner decisions required before implementation:

1. Browser font mode disables language stacks, so the explicit choice wins. Recommended.
2. Approve the `ru` stack in 15.3, and require verification on macOS, Windows, and Android before release.
3. Confirm that no new font asset is added in phase 1.

## 16. Final report (English)

**Decisions.** UI Locale is independent from URL and content. Default `en`. Stored in `localStorage` under `aihot-ui-locale`, accessed only through `browser-storage.ts`. No cookie, no URL prefix, no `Vary` change. Russian is added as interface text only. Chinese UI remains as the `zh` option. `html lang` stays content-based; interface containers and article containers carry their own `lang`.

**Translation strategy.** Option 2 (English source strings as keys) for literal calls, with four constraints (section 7.3). Non-literal arguments stay English until migrated. No mass migration.

**Paid AI.** Reading or switching the UI does not reach any paid or background path. Code paths were verified (section 10). Guarantee is tested in integration with `MODEL_CALLS_ENABLED=true` (tests 9, 10, 11). Tests are planned, not yet run.

**Verified facts this session.** Branch and remote state match the report. Local test stack baseline captured. `/en/…` returns 404 with `private, no-store` on this fork. Public HTML uses `Vary: Accept-Encoding` only.

**Remaining technical risks.** The `useT` audit (123 call sites) decides the real size of the change; fetch effects using `useLocale()` must not switch to UI locale; Russian flash on first load is inherent to the server-safe default; English default changes existing Chinese readers' interface (owner-approved); content-edition control is unresolved for future `ENGLISH` activation; the 726 figure from the earlier report was not verified and is replaced by measured counts.

**Typography (section 15).** The only reader font control is 字体 with site and browser font; there is no size control. Interface fonts follow UI Locale through `html[data-ui-locale]`; article fonts follow Content Locale through `.prose`; browser font mode wins. No font asset is needed in phase 1. Typography tests are designed but not run. Verified: the OG subset covers Latin, Cyrillic, and CJK in sampled strings, and system `system-ui` resolves to Noto Sans on clean Debian. Not verified: macOS, Windows, Android, iOS.

**No implementation was done.** No code, no commits, no PR, no deployment, no ASUSTOR or NAS access, no production change. Waiting for the owner's approval of this architecture and the implementation scope.

## 17. Implementation status (TASK 8.1)

Branch `feature/ui-locale-separation`, based on `638eca7`. Nothing merged, no PR, nothing deployed, `develop` and `main` untouched. Local verification only (Linux container, Node 24, the isolated `aihot-test` PostgreSQL stack). Commit hashes and push status are recorded in section 17.9.

### 17.1 What is implemented

- **Interface language (UI Locale)**: `en` (default), `ru`, `zh`. Stored under `aihot-ui-locale` through `browser-storage.ts`; server render and first client render use `en`; the saved value applies after hydration (`useSyncExternalStore`). Changing it sends no request (browser test below).
- **Content language** stays the address (`/en/` edition, `localeOf`). **Generation locale** is unchanged.
- **Selector placement**: the UI selector is the `语言 / Language` row in the existing `MoreMenu`. The `我的` page has **no** UI selector; the existing content switch there keeps its label `版本 / Edition` and its `ENGLISH` visibility. The duplicate introduced earlier was removed.
- **Admin**: `AdminArea` pins the interface to `zh` and keeps `.admin-area` on its own font.
- **Typography**: `--font-ui` switches to `--font-sans-ru` only under `html[data-ui-locale="ru"]`; `.prose` stays on `--font-sans`; browser font mode forces `inherit` for `.prose` and `.admin-area`. Size tokens unchanged. No font asset added.
- **Labels that describe content use the content translator (`useContentT`)**, not the interface translator: report and archive headings and counts, article rail labels (`收录于`, `来源`, `主题`, `标签`), the homepage heading (`精选`), event facts (`首报`/`First reported`, `更新`), topic counts, and the article version switch labels.

### 17.2 Translation resources and validation

- `packages/contracts/src/ui-ru.ts`: **19** Russian entries, all `pending-human-review`.
- `packages/contracts/src/ui-glossary.ts`: glossary with critical terms (`More`, `Appearance`, `Font`, `Language`, `Back`, `Back to top`, `Close`).
- `tests/i18n-check.ts` (pure rules), `tests/i18n-input.ts` (loads the repository files), `tests/i18n.test.ts` (validator run on the repository, plus release gate), `tests/i18n-mutation.test.ts` (six mutations).
- Rules: missing translations, stale keys, duplicate keys, invalid types and empty values, placeholder mismatch, invalid locales, unlisted dynamic strings, Chinese removed from or added to the scope (snapshot `tests/fixtures/ui-zh-literals.json`), glossary mismatch and wording to avoid, unused critical terms.
- **Mutation results**: all six mutations are detected by the expected rule (removed key, stale key, duplicate key, invalid locale, placeholder added to a value, Chinese literal removed from the whole scope).
- **Exclusions, documented**: the Chinese snapshot compares the **set** of literals, not their count (a literal that remains in one file of the scope is not a removal); the placeholder mutation injects a placeholder because the dictionary has no placeholder key today.
- **Rule change, for review**: `tests/web-text.ts` (the English-beside-Chinese architecture rule) accepted only `t`, `L` and `zh`. The content translator `tc` is now accepted too. It still requires the English second argument.

### 17.3 Human review status

| Stage | Russian entries |
|---|---|
| Technically validated (validator passes) | 19 |
| Linguistically reviewed by an independent qualified Russian-language reviewer | 0 |
| Owner-approved | 0 |

No reviewer has been appointed. The development agent has not reviewed the Russian linguistically. **The Russian interface is not release-ready.** The release gate test stays a `todo` until the status is `owner-approved`.

### 17.4 Verification results (final run, current tree)

| Suite | Tests | Pass | Fail | Skipped | Todo | Baseline `638eca7` (same environment) |
|---|---|---|---|---|---|---|
| Web (`npm run test:web`) | 127 | 120 | 0 | 6 (site configuration) | 1 (CDP) | 107 / 101 / 0 / 6 / 0 |
| Backend (`npm test`) | 1452 | 1413 | 1 | 37 | 1 | 1430 / 1392 / 1 / 37 / 0 |
| Standalone (`npm run test:standalone`) | 411 | 405 | 0 | 6 | 0 | 411 / 405 / 0 / 6 / 0 |
| Interface-language browser tests | 20 | 19 | 0 | 0 | 1 (CDP) | — |
| Translation validator + mutations | 10 | 9 | 0 | 0 | 1 (release gate) | — |
| Typecheck (`npm run typecheck`) | — | pass | | | | — |

- **Backend failure (current tree)**: `test fixtures and identities do not depend on the wall clock`. It fails on two **uncommitted test files that belong to another piece of work** (`tests/editorial-review.test.ts`, `tests/evidence-brief.test.ts`). Not caused by this change.
- **Backend failure (baseline)**: `every table and column is used by the code that reads and writes the database` — fails on `638eca7` as well. Not caused by this change.
- **Environment defects found and corrected while testing**: the Node container needs `git` (architecture rules call `git ls-files`) and `postgresql-client` (backup tests call `pg_dump`); without them many tests fail for reasons unrelated to the code. Both were installed for the runs above. The baseline used its own dependency volume so that workspace packages resolve to its tree.
- **Stale build**: standalone and browser tests read `apps/web/build`; a rebuild is required after source edits. Earlier reruns tested an old bundle until this was corrected.

### 17.5 Language-selector and content-edition checks

- `MoreMenu`: `语言 / Language` (UI) row, and the `版本 / Edition` content row under `ENGLISH`.
- `我的` page: original content switch, label `版本 / Edition`. No interface selector.

### 17.6 Admin

- The browser test uses the real route `/admin/login` (it was `/admin-login` in an earlier draft, which returned 404). It checks that the back office keeps its font and its Chinese title under a Russian interface and that public words do not appear in `.admin-area`. **Passes.**

### 17.7 Paid-AI and background isolation

- **Client side, tested**: `switching the interface language sends no request to the server` (browser, counts every document, API and content request during three language switches) — **passes**. No refetch, no API request, no cache invalidation caused by the interface language.
- **Backend and job queue, not implemented**: the tests required in section 9 of the task (LLM and embeddings stubs with `MODEL_CALLS_ENABLED=true`, `content.english-demand` and translation jobs enqueued in pg-boss) are **not implemented**. The interface language is never sent to the server, so no request path reaches the queue; the existing English-demand path is triggered by reading the English edition (`/api/site/en/...`), i.e. by the content language. A queue-level test with a positive control (an English-edition read enqueues the job) would need the full API and worker stack. **Gap, release blocker for the paid-AI requirement.**

### 17.8 Scope and known limits

- Phase 1 covers the 12 files in the validator's `UI_SCOPE` (the public shell and its shared controls) and the content labels listed in 17.1. Strings outside that scope keep their current text (English or Chinese) under the Russian interface until they are migrated and reviewed.
- No macOS, Windows, Android or iOS verification has been performed. Those are release requirements.
- Architecture rules: the two uncommitted files in 17.4 fail the wall-clock rule; the table-usage rule fails on the baseline too.

### 17.9 Commits and push

Branch `feature/ui-locale-separation`, pushed to `origin` (`638eca7..03ccf2b`). No PR, no merge, no change to `main` or `develop`.

| Commit | Subject |
|---|---|
| `bb4b281` | Add interface locale resources and their validator |
| `177b383` | Separate the interface language from the content language |
| `cdf9506` | Keep report, article and event labels in the content language |
| `03ccf2b` | Test the interface language and pin the Chinese fixtures |

- **CI status: not run.** `.github/workflows/check.yml` triggers on push to `main`/`develop`, on pull requests into them, and on manual dispatch. A push to this branch does not start it. Running it needs either a pull request (not requested) or a manual dispatch (needs owner approval).
- **Not committed, belonging to other work in the same working tree**: `apps/api/src/routes/admin.ts`, `apps/web/app/routes.ts`, `apps/web/app/routes/admin/content.tsx`, `apps/web/app/routes/admin/review*.tsx`, `database/migrations/0288_*`, `0289_*`, `packages/backend/src/admin/review.ts`, `packages/backend/src/admin/evidence-brief.ts`, `packages/contracts/src/editorial-review.ts`, `industry/sources.labour-market.candidate.json`, and the tests `editorial-review`, `evidence-brief`, `review-pipeline`.

### 17.10 Explicit confirmation

**No production, NAS, ASUSTOR, Portainer or deployment access was used or changed.** All work ran in the local repository and the isolated `aihot-test` Docker stack (volumes `aihot-test_db`, `aihot-test_data`, `aihot-test-node_modules`, `aihot-pw-cache`, `aihot-apt-*` kept). Nothing was merged, deployed or pushed to `main` or `develop`.

### 17.11 Remaining release blockers

1. Independent qualified Russian-language review of all 19 entries, then owner approval (no reviewer appointed).
2. Queue-level paid-AI isolation tests (section 17.7).
3. Manual verification of typography on macOS, Windows, Android and iOS (the Linux container cannot show the target fonts).
4. The CDP platform-font check is not available in this environment (`todo`).
5. Backend baseline failure (table usage) and the wall-clock failure from another piece of work must be resolved before a green CI.

## 18. Complete audit, paid-AI isolation, and CI verification (TASK 9)

### 18.1 Complete language call-site audit

- Full inventory: `_bmad-output/ui-locale-call-site-inventory.md` (generated by AST walk of all web files calling `useT`, `useContentT`, `useLocale`, or `translator` at commit `8c1ef3d`).
- **Scope:** 73 files, 205 component/helper rows:
  - Content: 73
  - Mixed (UI strings + content locale for URL/data): 48
  - UI: 55
  - UI (translator passed in from `useT`): 6
  - No translator (`L` phrases or helpers only): 23
- **Isolation:** 0 UI rows pass an interface translation into any request, URL, cache-key, or navigation sink (`apiIn`, `fetch`, `loadSuggestions`, `localizePath`, `feedPath`, `feedLink`, `reportsUrl`, `ogPath`, `navigate`).
- **Regression test:** `tests/ui-locale-call-sites.test.ts` enforces this AST rule across all non-test web files and includes a positive control verifying the detector flags a synthetic leak.
- **Admin:** No component in `routes/admin` or `features/admin` calls a public locale hook; `AdminArea` (`apps/web/app/features/admin/area.tsx`) wraps admin layouts in `UiLocalePin` (`zh`) and `.admin-area` typography.

### 18.2 Backend-level paid-AI and queue isolation

- Test file: `tests/english-site/interface-locale-isolation.test.ts`, executed via `npm run test:english-site` (chained into `npm test`) with `MODEL_CALLS_ENABLED=true`.
- Uses the real Fastify API (`buildApp()`), real `pg-boss` queue, and counting HTTP stubs for LLM (`stub`) and Embeddings (`embeddingsStub`) at the provider boundary.
- Verified:
  1. Requests carrying interface-language hints (`x-ui-locale: ru`, `cookie: aihot-ui-locale=ru`, `accept-language: ru-RU,ru;q=0.9`, `?ui=ru`) produce identical responses to plain requests and enqueue no extra jobs.
  2. Chinese edition reads with UI Locale hints never enqueue `content.english-demand` or any editorial/translation job.
  3. Unsupported content locale (`/api/site/ru/items/...`) is refused (`404`) and enqueues nothing, regardless of UI Locale hints.
  4. Zero LLM calls and zero Embeddings calls occur due to UI Locale hints.
  5. `git grep` confirms no server code (`packages/backend`, `apps/api`, `apps/worker`, `modules`, `packages/contracts/src/english.ts`, `packages/contracts/src/i18n.ts`) references `ui-locale`, `aihot-ui-locale`, or `UI_LOCALE`.
  6. Positive controls confirm a real English edition visit still enqueues `content.english-demand` and translates via the worker and LLM stub, and that Embeddings calls are counted through the provider boundary.

### 18.3 Backend baseline failure investigation

Reproducible comparison of `tests/architecture.test.ts` across three states in the same Node 24 container environment:

| State | Database | `tests/architecture.test.ts` | Failing test(s) & cause |
|---|---|---|---|
| Clean `638eca7` (baseline) | Shared `aihot_test` (port 5433) | 44 pass, 1 fail (45 total) | `every table and column is used...` fails on `table editorial_verdicts`, which exists in `aihot_test` from the other workstream's uncommitted migration `0288_editorial_verdicts.sql`. |
| Clean `8c1ef3d` (feature branch) | Shared `aihot_test` (port 5433) | 44 pass, 1 fail (45 total) | Identical failure (`table editorial_verdicts`) for the same reason. |
| Working tree (`AIHOT`) | Shared `aihot_test` (port 5433) | 43 pass, 2 fail (45 total) | `wall clock` fails on untracked `tests/editorial-review.test.ts:34` and `tests/evidence-brief.test.ts:44`; package-boundary test fails on the other workstream's uncommitted files. `every table and column...` passes only because untracked `packages/backend/src/admin/review.ts` references `editorial_verdicts`. |
| Clean `638eca7` (baseline) | Fresh `aihot_clean_test` | **45 pass, 0 fail** | None. |
| Clean `8c1ef3d` (feature branch) | Fresh `aihot_clean_test` | **45 pass, 0 fail** | None. |

Conclusion: neither `638eca7` nor `feature/ui-locale-separation` has any architecture or baseline failure on an uncontaminated database. All observed failures on `aihot_test` and the working tree come from uncommitted files and schema state belonging to the unrelated workstream.

### 18.4 Translation inventory and human-review package

- Review package: `_bmad-output/ui-russian-review-package.md`.
- 19 Russian strings in `packages/contracts/src/ui-ru.ts`, all `pending-human-review` (`RU_REVIEW_STATUS = "pending-human-review"`).
- Technically validated: **19 / 19** (`npm run test:i18n`).
- Linguistically reviewed by an independent qualified Russian reviewer: **0 / 19**.
- Owner-approved: **0 / 19**.

### 18.5 Full local verification (clean export of committed feature branch `8c1ef3d` + Docker test stack)

All checks below ran in a clean `git archive` export of `8c1ef3d` inside `node:24-trixie-slim` with isolated `node_modules`, `git`, `openssl`, `postgresql-client`, `fontconfig`, `fonts-wqy-zenhei`, `fonts-liberation`, and Playwright (`chromium` + `webkit`), plus `scripts/test-stack.sh` for the Docker stack and smoke checks:

| Check | Command | Result |
|---|---|---|
| TypeScript typecheck | `npm run typecheck` | exit `0` |
| Web production build | `npm run build -w @aihot/web` | exit `0` |
| Translation validator & mutations | `npm run test:i18n` | 10 tests: 9 pass, 0 fail, 0 skipped, 1 `todo` (`RELEASE_STATUS` gate) |
| Standalone suite | `npm run test:standalone` | 411 tests: 405 pass, 0 fail, 6 skipped, 0 `todo` |
| Web & browser suite | `npm run test:web` | 127 tests: 120 pass, 0 fail, 6 skipped (site config), 1 `todo` (CDP platform-font check) |
| Backend, architecture & call-site guard | `npm test` (part 1) | 1442 tests: 1404 pass, 0 fail, 37 skipped, 1 `todo` |
| Paid-AI & English-edition isolation | `npm run test:english-site` (`MODEL_CALLS_ENABLED=true`, part 2 of `npm test`) | 32 tests: 31 pass, 0 fail, 1 skipped (`ENGLISH === null` test), 0 `todo` |
| Docker test stack config | `scripts/test-stack.sh config` | exit `0` (`ok: the test stack configuration is valid (project aihot-test)`) |
| Docker test stack up & smoke + MCP | `scripts/test-stack.sh up && scripts/test-stack.sh smoke` | exit `0` (all 30 HTTP/route/feed/health checks + MCP contract check passed; stopped with `scripts/test-stack.sh stop`, volumes kept) |

### 18.6 CI and PR verification

Branch `feature/ui-locale-separation` is being pushed with `_bmad-output/` committed, and a pull request into `develop` is being opened for review and CI execution (`check.yml`). Remaining release blockers:
1. Independent qualified Russian-language review of all 19 entries, then owner approval (`RU_REVIEW_STATUS` / `RELEASE_STATUS` gate).
2. Manual typography verification on macOS, Windows, Android, and iOS.
3. CDP platform-font check (`todo` in this Linux environment).
