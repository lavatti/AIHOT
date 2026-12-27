import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "company-tracker",
  en: true,
  pages: [
    { path: "companies", file: "web/companies.tsx", en: true },
  ],
  apiPaths: [/^\/api\/companies(?:\/|$)/],
});
