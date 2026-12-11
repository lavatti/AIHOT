// Pins the interface language for an area of the site (the back office is Chinese only).
import type { ReactNode } from "react";
import type { UiLocale } from "@aihot/contracts/ui-locale";
import { Pinned } from "./ui-locale.ts";

export function UiLocalePin({ locale, children }: { locale: UiLocale; children: ReactNode }) {
  return <Pinned.Provider value={locale}>{children}</Pinned.Provider>;
}
