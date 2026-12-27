import type { WebModule } from "@aihot/web/modules";
import { L } from "@aihot/web/lib/i18n";

const IconBriefcase = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="7" width="18" height="13" rx="2" />
    <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" />
  </svg>
);

export const professionIntelligenceWeb: WebModule = {
  name: "profession-intelligence",
  sidebar: {
    sectionKey: "intelligence",
    section: L("市场洞察", "Intelligence"),
    items: [
      {
        to: "/professions",
        label: L("职业追踪", "Professions"),
        icon: IconBriefcase,
        covers: ["/professions"],
      },
    ],
  },
};

export default professionIntelligenceWeb;
