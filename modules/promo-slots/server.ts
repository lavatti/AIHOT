import { z } from "zod";
import type { ServerModule } from "@aihot/backend/modules";
import { sessionPrincipal } from "@aihot/backend/admin/auth";
import { isSafePromoUrl, isValidBgHex, listAllPromoSlots, listPublicPromoSlots, PROMO_THEME_IDS, updatePromoSlot } from "./backend/promos.ts";

const UpdatePromoSchema = z.object({
  enabled: z.boolean(),
  badge: z.string().min(1).max(24),
  highlight: z.string().max(12).default(""),
  theme: z.enum(PROMO_THEME_IDS).default("indigo"),
  bg_hex: z.string().max(7).default("").refine(isValidBgHex, "Background color must be #RRGGBB or empty"),
  title: z.string().max(60),
  subtitle: z.string().max(90),
  url: z.string().max(500).refine(isSafePromoUrl, "Only https://, http://, or relative /path URLs are allowed"),
  locale: z.enum(["all", "en", "ru", "zh"]),
});

export const promoSlotsServer: ServerModule = {
  name: "promo-slots",

  http(app) {
    app.get<{ Querystring: { locale?: string } }>("/api/promos", async (req, reply) => {
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      const slots = await listPublicPromoSlots(req.query.locale);
      return { slots };
    });

    app.get("/api/admin/promos", async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const session = await sessionPrincipal(req.headers.cookie);
      if (!session) return reply.code(401).send({ error: "Unauthorized" });
      const slots = await listAllPromoSlots();
      return { slots };
    });

    app.put<{ Params: { slot: string }; Body: unknown }>("/api/admin/promos/:slot", async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const session = await sessionPrincipal(req.headers.cookie);
      if (!session) return reply.code(401).send({ error: "Unauthorized" });
      const csrf = req.headers["x-csrf-token"];
      if (typeof csrf !== "string" || csrf !== session.csrf) {
        return reply.code(403).send({ error: "Invalid CSRF token" });
      }
      const slotNum = Number(req.params.slot);
      if (!Number.isInteger(slotNum) || slotNum < 1 || slotNum > 5) {
        return reply.code(400).send({ error: "Slot must be between 1 and 5" });
      }
      const parsed = UpdatePromoSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid promo payload", issues: parsed.error.issues });
      }
      const saved = await updatePromoSlot(slotNum as 1 | 2 | 3 | 4 | 5, parsed.data, session.name, req.id);
      return { slot: saved };
    });
  },
};

export default promoSlotsServer;
