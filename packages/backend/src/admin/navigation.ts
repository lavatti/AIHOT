import type { AdminNavCounts } from "@aihot/contracts/admin";
import { sql } from "../db.ts";
import { awaitingRelease } from "../providers/receipts.ts";

/** Items waiting for the admin, on the navigation: new feedback, failing sources, receipts/deliveries in doubt, pending approvals. */
export async function navCounts(): Promise<AdminNavCounts> {
  const [c] = await sql<AdminNavCounts[]>`
    SELECT (SELECT count(*)::int FROM feedback WHERE status = 'new') AS feedback,
           (SELECT count(*)::int FROM sources WHERE enabled AND health = 'failing') AS sources,
           (SELECT count(*)::int FROM receipts WHERE ${awaitingRelease()}) + (SELECT count(*)::int FROM deliveries WHERE status = 'unknown') AS runs,
           (SELECT count(*)::int FROM admin_approvals WHERE status = 'pending_human' AND expires_at > now()) AS approvals`;
  return c!;
}
