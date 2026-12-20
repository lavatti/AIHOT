import type { WebModule } from "@aihot/web/modules";
import { L } from "@aihot/web/lib/i18n";

const IconGlobe = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M2 12h20" />
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
  </svg>
);

export const countryIntelligenceWeb: WebModule = {
  name: "country-intelligence",
  sidebar: {
    sectionKey: "intelligence",
    section: L("市场洞察", "Intelligence"),
    items: [
      {
        to: "/countries",
        label: L("国家洞察", "Country Intelligence"),
        icon: IconGlobe,
        covers: ["/countries"],
      },
    ],
  },
};

export default countryIntelligenceWeb;
