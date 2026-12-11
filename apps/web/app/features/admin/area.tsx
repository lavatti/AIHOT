// The back office keeps its own language (Chinese only) and its own typography, whatever the reader chose for the
// public interface. display: contents leaves the layout unchanged; the class carries the font rule (app.css).
import type { ReactNode } from "react";
import { UiLocalePin } from "../../lib/ui-locale-pin.tsx";

export function AdminArea({ children }: { children: ReactNode }) {
  return (
    <UiLocalePin locale="zh">
      <div className="admin-area contents">{children}</div>
    </UiLocalePin>
  );
}
