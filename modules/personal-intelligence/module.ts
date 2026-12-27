import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "personal-intelligence",
  apiPaths: [/^\/api\/me\/state(?:\/|$)/],
});
