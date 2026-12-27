import type { WebModule } from "@aihot/web/modules";
import { L } from "@aihot/web/lib/i18n";

const IconBuilding = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M9 8h1M14 8h1M9 12h1M14 12h1M9 16h6" />
  </svg>
);

export const companyTrackerWeb: WebModule = {
  name: "company-tracker",
  sidebar: {
    sectionKey: "intelligence",
    section: L("市场洞察", "Intelligence"),
    items: [
      {
        to: "/companies",
        label: L("企业追踪", "Companies"),
        icon: IconBuilding,
        covers: ["/companies"],
      },
    ],
  },
};

export default companyTrackerWeb;
