import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "data-api",
  en: true,
  pages: [
    { path: "developers", file: "web/developers.tsx", en: true },
  ],
  apiPaths: [/^\/api\/data(?:\/|$)/],
});
