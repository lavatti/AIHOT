import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "promo-slots",
  apiPaths: [/^\/api\/promos(?:\/|$)/],
});
