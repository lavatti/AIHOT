import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "country-intelligence",
  en: true,
  pages: [
    { path: "countries", file: "web/countries.tsx", en: true },
    { path: "countries/:code", file: "web/country-detail.tsx", en: true },
  ],
  apiPaths: [/^\/api\/countries(?:\/|$)/],
});
