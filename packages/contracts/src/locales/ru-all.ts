// The one Russian dictionary: every file here is merged, later files never override earlier ones (a duplicate key is a test failure).
// Each workstream adds its own file; keys are the exact English strings of t(zh, en).
import { RU_UI } from "../ui-ru.ts";
import { RU_UI_EXTENDED } from "../ui-ru-extended.ts";
import { RU_UI_BULK } from "../ui-ru-bulk.ts";
import { RU_ADMIN_A } from "./ru-admin-a.ts";
import { RU_ADMIN_B } from "./ru-admin-b.ts";
import { RU_ADMIN_C } from "./ru-admin-c.ts";
import { RU_ADMIN_D } from "./ru-admin-d.ts";
import { RU_SITE } from "./ru-site.ts";
import { RU_TAXONOMY } from "./ru-taxonomy.ts";

export const RU_SOURCES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  core: RU_UI, extended: RU_UI_EXTENDED, bulk: RU_UI_BULK,
  adminA: RU_ADMIN_A, adminB: RU_ADMIN_B, adminC: RU_ADMIN_C, adminD: RU_ADMIN_D, site: RU_SITE, taxonomy: RU_TAXONOMY,
};

export const RU_ALL: Readonly<Record<string, string>> = Object.assign({}, ...Object.values(RU_SOURCES).reverse());
