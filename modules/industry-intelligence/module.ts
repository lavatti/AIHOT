import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "industry-intelligence",
  en: true,
  pages: [
    { path: "industries", file: "web/industries.tsx", en: true },
    { path: "industries/:slug", file: "web/industry-detail.tsx", en: true },
  ],
  apiPaths: [/^\/api\/industries(?:\/|$)/],
});
