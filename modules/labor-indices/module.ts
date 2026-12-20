import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "labor-indices",
  en: true,
  pages: [
    { path: "indices", file: "web/indices.tsx", en: true },
    { path: "indices/:slug", file: "web/index-detail.tsx", en: true },
  ],
  apiPaths: [/^\/api\/indices(?:\/|$)/],
});
