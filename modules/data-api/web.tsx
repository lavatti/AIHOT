import type { WebModule } from "@aihot/web/modules";
import { L } from "@aihot/web/lib/i18n";

const IconCode = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
);

export const dataApiWeb: WebModule = {
  name: "data-api",
  sidebar: {
    sectionKey: "intelligence",
    section: L("市场洞察", "Intelligence"),
    items: [
      {
        to: "/developers",
        label: L("数据接口", "Data API"),
        icon: IconCode,
        covers: ["/developers"],
      },
    ],
  },
};

export default dataApiWeb;
