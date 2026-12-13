// The back office uses the shared UI locale and its own typography. display: contents leaves the layout unchanged;
// the class carries the font rule (app.css).
import type { ReactNode } from "react";

export function AdminArea({ children }: { children: ReactNode }) {
  return <div className="admin-area contents">{children}</div>;
}
