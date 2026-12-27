// The backend of the site's modules, installed by the api and the worker when they start (site/modules/index.ts).
import type { ServerModule } from "@aihot/backend/modules";
import laborIndicesServer from "../../modules/labor-indices/server.ts";
import countryIntelligenceServer from "../../modules/country-intelligence/server.ts";
import dataApiServer from "../../modules/data-api/server.ts";
import researchReportsServer from "../../modules/research-reports/server.ts";
import industryIntelligenceServer from "../../modules/industry-intelligence/server.ts";
import editorialBriefingServer from "../../modules/editorial-briefing/server.ts";
import companyTrackerServer from "../../modules/company-tracker/server.ts";
import personalIntelligenceServer from "../../modules/personal-intelligence/server.ts";
import professionIntelligenceServer from "../../modules/profession-intelligence/server.ts";
import promoSlotsServer from "../../modules/promo-slots/server.ts";

export const SERVER_MODULES: readonly ServerModule[] = [laborIndicesServer, countryIntelligenceServer, dataApiServer, researchReportsServer, industryIntelligenceServer, editorialBriefingServer, companyTrackerServer, personalIntelligenceServer, professionIntelligenceServer, promoSlotsServer];
