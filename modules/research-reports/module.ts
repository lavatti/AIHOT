import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "research-reports",
  en: true,
  pages: [
    { path: "reports", file: "web/reports.tsx", en: true },
    { path: "reports/:slug", file: "web/report-detail.tsx", en: true },
  ],
  apiPaths: [/^\/api\/research-reports(?:\/|$)/, /^\/og\/(?:en\/)?research\/[^/]+\.png$/],
});
