import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "profession-intelligence",
  en: true,
  pages: [
    { path: "professions", file: "web/professions.tsx", en: true },
    { path: "professions/:slug", file: "web/profession-detail.tsx", en: true },
  ],
  apiPaths: [/^\/api\/professions(?:\/|$)/],
});
