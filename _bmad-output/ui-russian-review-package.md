# Russian interface text: review package

**Status: `pending-human-review`.** Nothing in this package is linguistically reviewed or approved.

- **Technically validated** (automated): the translation validator (`npm run test:i18n`, `tests/i18n.test.ts`, `tests/i18n-mutation.test.ts`) finds every key present, no stale or duplicate keys, placeholders unchanged, and the glossary entries used. This says nothing about the wording.
- **Linguistically reviewed** (human): **0 of 19.** No independent qualified Russian-language reviewer has been named or has reviewed these strings. The development agent did not review them and does not certify them.
- **Owner-approved**: **0 of 19.** The owner has not approved the terminology or the strings.

The release gate (`tests/i18n.test.ts`, `RELEASE_STATUS`) keeps the Russian interface out of release-ready state until every entry is `owner-approved`.

## For the reviewer

1. Read each row in its context: the screen, the control, and the glossary term. Where a row names a control, look at its label, not at the sentence alone.
2. For each row fill in the columns on the right: a decision (`approve`, `change`, or `reject`), a corrected text if you change it, and a comment. Keep the Russian as short as the English control allows; these are buttons, menu rows and accessible names.
3. Check the glossary column. Where an entry says *avoid*, that wording must not appear for that term.
4. Do not change the English source column: it is the key the code uses. A change to the source is a code change.
5. Record your name, role and date in the review record, not in this file. Only the owner records approval.

Screenshots: **none in this package.** The strings are short controls. The places where each one appears are listed below so the reviewer can open the screen in the running site (select *Русский* in the *More* menu, where the interface language row is). Where a screen is needed for a decision, it should be captured from a running site, not invented.

## Entries

| # | English source (the key) | Russian (draft) | Where it appears (web code) | Context | Glossary | Critical | Technically validated | Linguistically reviewed | Owner-approved | Reviewer decision | Corrected text | Comment |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Appearance | Оформление | `web/components/shell/MoreMenu.tsx:103`<br>`web/components/shell/ThemeSwitch.tsx:47`<br>`web/routes/more.tsx:104` | Menu row for the light and dark theme. | Оформление (avoid: "Внешний вид") | true | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 2 | Font | Шрифт | `web/components/shell/FontSelect.tsx:10`<br>`web/components/shell/MoreMenu.tsx:106`<br>`web/routes/more.tsx:109` | Menu row for the typeface setting. | Шрифт | true | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 3 | Site font | Шрифт сайта | `web/components/shell/FontSelect.tsx:11` | Option: the site's own typeface. | Шрифт сайта | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 4 | Browser font | Шрифт браузера | `web/components/shell/FontSelect.tsx:12` | Option: the browser's default typeface. | Шрифт браузера | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 5 | More | Ещё | `web/components/shell/MoreMenu.tsx:79`<br>`web/components/shell/MoreMenu.tsx:86` | Menu that opens from the bottom bar; not a quantity. | Ещё (avoid: "Больше") | true | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 6 | Language | Язык | `web/components/shell/LanguageSwitch.tsx:34`<br>`web/components/shell/LanguageSwitch.tsx:77`<br>`web/components/shell/MoreMenu.tsx:110` | Menu row for the interface language (the reader's choice of words). | Язык (avoid: "Локаль", "Lang") | true | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 7 | Edition | Издание | `web/components/shell/MoreMenu.tsx:115`<br>`web/routes/more.tsx:117` | Menu row for the English edition's address; shown only on a site that has one. | Издание | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 8 | Tabs | Разделы | `web/components/shell/TabBar.tsx:44` | Accessible name of the bottom navigation bar. | Разделы (avoid: "Вкладки") | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 9 | New updates | Есть обновления | `web/components/shell/Sidebar.tsx:49`<br>`web/components/shell/Sidebar.tsx:87`<br>`web/components/shell/TabBar.tsx:71`<br>`web/routes/more.tsx:74` | Marker on a tab that has new content. | Есть обновления | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 10 | Back | Назад | `web/components/shell/BackLink.tsx:31`<br>`web/components/shell/BackLink.tsx:33`<br>`web/components/shell/PhoneBar.tsx:70`<br>`web/routes/item.tsx:282` | Navigation back to the previous page. | Назад (avoid: "Обратно") | true | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 11 | Back to top | Наверх | `web/components/shell/Chrome.tsx:82` | Button that scrolls to the top of an article or page. | Наверх | true | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 12 | Main | Основная навигация | `web/components/shell/Sidebar.tsx:70`<br>`web/components/shell/Sidebar.tsx:114` | Accessible name of the main site navigation. | Основная навигация | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 13 | Open source on GitHub | Открытый код на GitHub | `web/components/shell/Sidebar.tsx:142`<br>`web/components/shell/Sidebar.tsx:143`<br>`web/routes/more.tsx:138` | Link to the project's source code. | Открытый код на GitHub | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 14 | Close | Закрыть | `web/components/ui/Lightbox.tsx:184`<br>`web/components/ui/Sheet.tsx:175`<br>`web/components/ui/Sheet.tsx:192`<br>`web/routes/starred.tsx:183` | Button that closes a sheet, dialog or image viewer. | Закрыть (avoid: "Выход") | true | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 15 | Previous image | Предыдущее изображение | `web/components/ui/Lightbox.tsx:189` | Image viewer: previous picture. | Предыдущее изображение | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 16 | Next image | Следующее изображение | `web/components/ui/Lightbox.tsx:192` | Image viewer: next picture. | Следующее изображение | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 17 | Image | Изображение | `web/components/ui/Lightbox.tsx:168` | Image viewer label. | Изображение (avoid: "Картинка") | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 18 | Now reading | Сейчас читаете | `web/components/ui/OutlineSheet.tsx:44` | Outline marker for the heading the reader is at. | Сейчас читаете | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |
| 19 | Contents | Содержание | `web/components/ui/OutlineSheet.tsx:23`<br>`web/features/copy/CopyPage.tsx:31`<br>`web/features/copy/CopyPage.tsx:32`<br>`web/features/item/ReaderTools.tsx:92`<br>+2 more | Outline of an article's headings. | Содержание (avoid: "Оглавление") | false | yes (validator) | no | no | _pending_ | _pending_ | _pending_ |

## Known gaps the reviewer should know about

- **Dynamic text is not in the dictionary.** `BackLink` builds `Back to <screen>` (`t(\`返回${…}\`, \`Back to ${…}\`)`). The English composed sentence is not a key, so the Russian interface shows it in English. Adding it needs a template entry; that is a code change to be decided separately.
- **Scope.** The dictionary covers the public shell and its shared controls (the 12 files in `UI_SCOPE`). Strings on other screens stay in their current language under the Russian interface until they are migrated and reviewed.
- **Plurals and numbers.** None of the 19 strings has a plural or a placeholder. The image viewer's counter (`Image ${index + 1} of ${images.length}`, in `web/components/ui/Lightbox.tsx`) is a dynamic string with numbers: it is not a dictionary key, so the Russian interface shows it in English. Like `Back to`, it needs a template entry before it can be translated.
- **Glossary status.** The glossary (`packages/contracts/src/ui-glossary.ts`) is a development draft until the owner approves the terminology policy.

