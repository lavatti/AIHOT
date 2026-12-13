# Localization conventions (binding for every contributor and agent)

Three independent layers. Never mix them.

| Layer | Examples | Language follows | Mechanism |
|---|---|---|---|
| UI | buttons, menus, headings, statuses, forms, errors, admin, aria/title/placeholder/alt | the reader's **UI locale** (en default, ru, zh) | `t(zh, en)` from `useT()` (components), `L(zh, en)` + `t(phrase)` (module-level constants) |
| Product taxonomy | categories, channels, topics, section names, tags shown to readers | the **UI locale**, keyed by a stable id | label tables keyed by id with en/ru/zh; never show the Chinese source label to en/ru |
| Editorial content | articles, summaries, AI text from sources | the content's own language (path `/en/...`), original kept, translation status explicit | not part of UI dictionaries |

## Message format (do not invent another)
* `t("中文原文", "English")` — the Chinese string is kept **byte-for-byte as it was** (zh output must not change); English is the source key; Russian is looked up by the exact English string in `packages/contracts/src/locales/ru-*.ts`.
* Parameters: `t("共 {n} 条", "{n} items", { n })`. Placeholder names identical in zh, en and ru. Never build sentences with `${}` template literals inside `t()`; never concatenate translated fragments.
* Plurals: separate keys per form chosen by code, Russian via `pluralRu`.
* Module-level text (outside components): `L("中文", "English")`, rendered with `t(phrase)`.
* Text that is data and must stay as is (a prefix to match, a name from a feed, a CJK endonym like the language switcher's "中文"): wrap in `zh("…")` from `@aihot/contracts/i18n`. Every such use is an audited exception.
* Attributes (`title`, `aria-label`, `placeholder`, `alt`, `aria-description`) are user text: same rules.
* Do not translate: URLs, ids, enum values sent to the API, CSS classes, code, env names, product names (`LabourLens`, `Artanovskaya`).
* Russian: natural, formal «вы», sentence case, glossary: Top Picks=Главное, Trending=Тренды, Saved=Сохранённое, Source=Источник, Daily=Дайджест, Heat=Активность, Story=История. Keep placeholders exactly.
* Never put user-visible text in `.ts` constants without `L()`/`t()` or an explicit `zh()` exception.
