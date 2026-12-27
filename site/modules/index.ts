// The modules this site runs (modules/<name>/, see docs/architecture.md). A module has a line in each list
// it has an entry for: here for its addresses (module.ts), in server.ts for its backend, in web.ts for its
// pages' parts. Each list keeps the order its entries appear in on the site.
import type { ModuleDeclaration } from "@aihot/contracts/modules";
import laborIndices from "../../modules/labor-indices/module.ts";
import countryIntelligence from "../../modules/country-intelligence/module.ts";
import dataApi from "../../modules/data-api/module.ts";
import researchReports from "../../modules/research-reports/module.ts";
import industryIntelligence from "../../modules/industry-intelligence/module.ts";
import editorialBriefing from "../../modules/editorial-briefing/module.ts";
import companyTracker from "../../modules/company-tracker/module.ts";
import personalIntelligence from "../../modules/personal-intelligence/module.ts";
import professionIntelligence from "../../modules/profession-intelligence/module.ts";
import promoSlots from "../../modules/promo-slots/module.ts";

export const MODULES: readonly ModuleDeclaration[] = [laborIndices, countryIntelligence, dataApi, researchReports, industryIntelligence, editorialBriefing, companyTracker, personalIntelligence, professionIntelligence, promoSlots];
