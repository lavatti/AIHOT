import { z } from "zod";
import type { ServerModule } from "@aihot/backend/modules";
import { getCompanyTrackerData } from "./backend/tracker.ts";

export const companyTrackerServer: ServerModule = {
  name: "company-tracker",

  http(app) {
    app.get<{ Querystring: { days?: string } }>("/api/companies", async (req, reply) => {
      const raw = Number(req.query.days ?? 30);
      const days = raw === 7 || raw === 90 ? raw : 30;
      reply.header("Cache-Control", "public, max-age=120, stale-while-revalidate=300");
      return getCompanyTrackerData(days);
    });
  },

  sitemap: {
    async entries() {
      return [
        { loc: "/companies", changefreq: "daily", priority: 0.7, english: true },
      ];
    },
  },

  llms() {
    return {
      api: ["- `GET /api/companies?days=30` — Deterministic Hiring / Layoffs / RTO company leaderboard and surging skills tracker"],
      pages: ["- `/companies` — Company Hiring, Layoffs & RTO Tracker + Skills Leaderboard"],
    };
  },

  agent: {
    abilities: [
      {
        path: "/companies",
        title: "Company & Skills Tracker",
        ask: "Which companies are hiring, laying off, or enforcing RTO, and which workforce skills are surging",
        etagPrefix: "company-tracker",
        cacheControl: "public, max-age=120",
        async answer() {
          const data = await getCompanyTrackerData(30);
          const lines = [`# LabourLens Company & Skills Tracker (${data.windowDays}d)`, ""];
          for (const c of data.companies.slice(0, 10)) {
            lines.push(`- **${c.name}**: ${c.hiringCount} hiring, ${c.layoffCount} layoffs, ${c.rtoCount} RTO (${c.totalSignals} signals)`);
          }
          return lines.join("\n");
        },
        mcp: {
          tool: "get_company_tracker",
          use: "for hiring vs layoff vs RTO signals by company and surging workforce skills",
          description: "Returns deterministic company hiring/layoffs/RTO leaderboard and skills mention ranking.",
          input: z.object({ days: z.number().int().optional() }),
          async run(args) {
            const raw = typeof args.days === "number" ? args.days : 30;
            const data = await getCompanyTrackerData(raw === 7 || raw === 90 ? raw : 30);
            const lines = [
              `# Company & Skills Tracker (${data.windowDays}d, ${data.scannedArticles} signals)`,
              "",
              "## Top Companies",
              ...data.companies.slice(0, 10).map((c) => `- ${c.name}: hiring=${c.hiringCount}, layoffs=${c.layoffCount}, rto=${c.rtoCount}, net=${c.netMomentum}`),
              "",
              "## Surging Skills",
              ...data.skills.slice(0, 8).map((s) => `- ${s.label}: ${s.mentions} (${s.sharePct}%)`),
            ];
            return { text: lines.join("\n"), structured: data as unknown as Record<string, unknown> };
          },
        },
      },
    ],
  },
};

export default companyTrackerServer;
