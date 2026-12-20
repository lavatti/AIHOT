import type { WebModule } from "@aihot/web/modules";
import { L } from "@aihot/web/lib/i18n";

const IconChart = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 3v18h18" />
    <path d="m19 9-5 5-4-4-3 3" />
  </svg>
);

export const laborIndicesWeb: WebModule = {
  name: "labor-indices",
  sidebar: {
    sectionKey: "intelligence",
    section: L("市场洞察", "Intelligence"),
    items: [
      {
        to: "/indices",
        label: L("劳动力指数", "Market Indices"),
        icon: IconChart,
        covers: ["/indices"],
      },
    ],
  },
};

export default laborIndicesWeb;
