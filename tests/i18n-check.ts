// The translation validator: pure checks over the text of the translation resources, so that the mutation tests can
// run the same rules on changed copies (tests/i18n-mutation.test.ts). Technical checks only: they prove that the
// resources are complete, well formed and consistent, not that the Russian is good. See tests/i18n.test.ts and
// _bmad-output/ui-locale-architecture.md ("Translation validation").
import { parse } from "@babel/parser";

/** The interface files translated in phase 1 (the public shell and its shared controls). */
export const UI_SCOPE = [
  "apps/web/app/routes/admin/layout.tsx",
  "apps/web/app/components/shell/MoreMenu.tsx",
  "apps/web/app/components/shell/FontSelect.tsx",
  "apps/web/app/components/shell/ThemeSwitch.tsx",
  "apps/web/app/components/shell/LanguageSwitch.tsx",
  "apps/web/app/components/shell/TabBar.tsx",
  "apps/web/app/components/shell/PhoneBar.tsx",
  "apps/web/app/components/shell/BackLink.tsx",
  "apps/web/app/components/shell/Sidebar.tsx",
  "apps/web/app/components/shell/Chrome.tsx",
  "apps/web/app/components/ui/Sheet.tsx",
  "apps/web/app/components/ui/Lightbox.tsx",
  "apps/web/app/components/ui/OutlineSheet.tsx",
];

/**
 * Dynamic strings in scope (template literals with values) cannot be looked up by exact match. Each is listed with
 * its English form, so that it stays English under the Russian interface on purpose, and the list is reviewed.
 */
export const DYNAMIC_IN_SCOPE: Array<{ file: string; english: string }> = [
  { file: "apps/web/app/components/shell/BackLink.tsx", english: "Back to ${t(behind)}" },
  { file: "apps/web/app/components/shell/Sidebar.tsx", english: "${SITE.name} home" },
  { file: "apps/web/app/components/ui/Lightbox.tsx", english: "Image ${index + 1} of ${images.length}" },
];

/** The locale identifiers the interface supports. Anything else is a defect. */
export const EXPECTED_UI_LOCALES = ["en", "ru", "zh"];

export interface Call { file: string; line: number; args: Array<{ kind: "string" | "template" | "other"; value: string }> }

export interface GlossaryTerm { english: string; russian: string; avoid?: string[]; critical: boolean }

export interface TranslationInput {
  /** The text of packages/contracts/src/ui-ru.ts. */
  ruSource: string;
  /** The text of packages/contracts/src/ui-locale.ts (for UI_LOCALES). */
  localesSource: string;
  /** The text of each translated-scope file, by repository path. */
  scopeSources: Record<string, string>;
  /** The Chinese literals recorded in tests/fixtures/ui-zh-literals.json. */
  snapshot: string[];
  dynamicAllowed: Array<{ file: string; english: string }>;
  glossary: readonly GlossaryTerm[];
}

export interface Issue { rule: string; detail: string }

const placeholders = (text: string) => [...text.matchAll(/\{[^{}]*\}/g)].map((m) => m[0]).sort().join(" ");

/** Every t(...) call in one file, with its literal arguments read from the AST. */
export function tCalls(file: string, source: string): Call[] {
  const ast = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const calls: Call[] = [];
  const visit = (node: any) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "t") {
      calls.push({
        file,
        line: node.loc.start.line,
        args: node.arguments.map((a: any) => {
          if (a.type === "StringLiteral") return { kind: "string" as const, value: a.value };
          if (a.type === "TemplateLiteral") {
            const text = a.quasis.map((q: any, i: number) => q.value.cooked + (i < a.expressions.length ? "${" + source.slice(a.expressions[i].start, a.expressions[i].end) + "}" : "")).join("");
            return { kind: "template" as const, value: text };
          }
          return { kind: "other" as const, value: "" };
        }),
      });
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      const child = node[key];
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === "object") visit(child);
    }
  };
  visit(ast.program);
  return calls;
}

/** The entries of `export const RU_UI = {…}` as written, read from the AST (so a duplicate key is still seen). */
export function ruEntries(ruSource: string): Array<{ key: string; value: string | undefined; kind: string; line: number }> {
  const ast = parse(ruSource, { sourceType: "module", plugins: ["typescript"] });
  const declaration = ast.program.body.find((n: any) => n.type === "ExportNamedDeclaration" && n.declaration?.declarations?.[0]?.id?.name === "RU_UI") as any;
  if (!declaration) return [];
  let init = declaration.declaration.declarations[0].init;
  if (init.type === "TSAsExpression") init = init.expression;
  return init.properties.map((p: any) => ({
    key: p.key.type === "StringLiteral" ? p.key.value : p.key.name,
    value: p.value.type === "StringLiteral" ? p.value.value : undefined,
    kind: p.value.type,
    line: p.loc.start.line,
  }));
}

/** The string literals of `export const NAME = [...]` in a source text. */
export function literalArray(source: string, name: string): string[] | null {
  const ast = parse(source, { sourceType: "module", plugins: ["typescript"] });
  const declaration = ast.program.body.find((n: any) => n.type === "ExportNamedDeclaration" && n.declaration?.declarations?.[0]?.id?.name === name) as any;
  if (!declaration) return null;
  let init = declaration.declaration.declarations[0].init;
  if (init.type === "TSAsExpression") init = init.expression;
  return init.elements.map((e: any) => e.value);
}

/** The Chinese string literals in the translated scope, sorted: the snapshot is compared against this. */
export function chineseLiterals(scopeSources: Record<string, string>): string[] {
  const calls = Object.entries(scopeSources).flatMap(([file, source]) => tCalls(file, source));
  return [...new Set(calls.flatMap((c) => c.args.filter((a) => a.kind === "string" && /[㐀-鿿]/.test(a.value)).map((a) => a.value)))].sort();
}

/** Runs every rule. An empty result means the resources pass; each issue names the rule it broke. */
export function checkTranslations(input: TranslationInput): Issue[] {
  const issues: Issue[] = [];
  const calls = Object.entries(input.scopeSources).flatMap(([file, source]) => tCalls(file, source));
  const literalEnglish = new Set(calls.filter((c) => c.args.length === 2 && c.args[1]!.kind === "string").map((c) => c.args[1]!.value));
  const dynamicEnglish = new Set(calls.filter((c) => c.args.length === 2 && c.args[1]!.kind === "template").map((c) => c.args[1]!.value));

  const entries = ruEntries(input.ruSource);
  const first = new Map<string, number>();
  for (const e of entries) {
    if (first.has(e.key)) issues.push({ rule: "duplicate-key", detail: `"${e.key}" at ui-ru.ts:${e.line} repeats line ${first.get(e.key)}` });
    else first.set(e.key, e.line);
    if (e.kind !== "StringLiteral") issues.push({ rule: "invalid-value-type", detail: `"${e.key}" at ui-ru.ts:${e.line} is ${e.kind}, not a string` });
  }
  const ru: Record<string, string> = {};
  for (const e of entries) if (typeof e.value === "string") ru[e.key] = e.value;

  for (const [key, value] of Object.entries(ru)) {
    if (key.length === 0 || key !== key.trim() || key.includes("\n")) issues.push({ rule: "invalid-key", detail: JSON.stringify(key) });
    if (value.trim().length === 0) issues.push({ rule: "empty-translation", detail: `"${key}" has no Russian text` });
    else if (value !== value.trim()) issues.push({ rule: "invalid-value", detail: `"${key}": surrounding whitespace` });
    if (value.includes("${")) issues.push({ rule: "code-in-translation", detail: `"${key}"` });
    if (placeholders(value) !== placeholders(key)) issues.push({ rule: "placeholder-mismatch", detail: `"${key}": English [${placeholders(key)}], Russian [${placeholders(value)}]` });
  }

  for (const text of literalEnglish) if (!Object.hasOwn(ru, text)) issues.push({ rule: "missing-translation", detail: `no Russian entry for ${JSON.stringify(text)}` });
  for (const key of Object.keys(ru)) if (!literalEnglish.has(key)) issues.push({ rule: "stale-key", detail: `"${key}" is used by no t() in the scope` });
  for (const text of dynamicEnglish) if (!input.dynamicAllowed.some((d) => d.english === text)) issues.push({ rule: "unlisted-dynamic-string", detail: JSON.stringify(text) });
  for (const c of calls) {
    if (c.args.length === 2 && c.args[1]!.kind === "string" && c.args[1]!.value.trim() === "") issues.push({ rule: "empty-english", detail: `${c.file}:${c.line}` });
  }

  const current = chineseLiterals(input.scopeSources);
  for (const text of input.snapshot) if (!current.includes(text)) issues.push({ rule: "chinese-removed", detail: JSON.stringify(text) });
  for (const text of current) if (!input.snapshot.includes(text)) issues.push({ rule: "chinese-added-unreviewed", detail: JSON.stringify(text) });

  const locales = literalArray(input.localesSource, "UI_LOCALES");
  if (JSON.stringify(locales) !== JSON.stringify(EXPECTED_UI_LOCALES)) issues.push({ rule: "invalid-locale", detail: `UI_LOCALES is ${JSON.stringify(locales)}` });

  for (const term of input.glossary) {
    if (ru[term.english] !== term.russian) issues.push({ rule: "glossary-mismatch", detail: `"${term.english}"` });
    for (const word of term.avoid ?? []) if (term.russian.includes(word)) issues.push({ rule: "glossary-avoided-wording", detail: `"${term.english}" uses "${word}"` });
    if (term.critical && !literalEnglish.has(term.english)) issues.push({ rule: "critical-term-unused", detail: `"${term.english}"` });
  }
  return issues;
}
