// What the site's modules add to the web pages (site/modules/index.ts).
import type { WebModule } from "@aihot/web/modules";
import laborIndicesWeb from "../../modules/labor-indices/web.tsx";
import countryIntelligenceWeb from "../../modules/country-intelligence/web.tsx";
import dataApiWeb from "../../modules/data-api/web.tsx";
import researchReportsWeb from "../../modules/research-reports/web.tsx";
import industryIntelligenceWeb from "../../modules/industry-intelligence/web.tsx";
import companyTrackerWeb from "../../modules/company-tracker/web.tsx";
import professionIntelligenceWeb from "../../modules/profession-intelligence/web.tsx";

export const WEB_MODULES: readonly WebModule[] = [laborIndicesWeb, countryIntelligenceWeb, dataApiWeb, researchReportsWeb, industryIntelligenceWeb, companyTrackerWeb, professionIntelligenceWeb];
