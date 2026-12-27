import assert from "node:assert/strict";
import test from "node:test";
import { filterEnabledPromos, isSafePromoUrl, isValidBgHex } from "../backend/promos.ts";

test("promo-slots: validates safe target URLs and blocks javascript/data XSS", () => {
  assert.equal(isSafePromoUrl("https://artanovskaya.com/club"), true);
  assert.equal(isSafePromoUrl("/reports"), true);
  assert.equal(isSafePromoUrl(""), true);
  assert.equal(isSafePromoUrl("javascript:alert(1)"), false);
  assert.equal(isSafePromoUrl("data:text/html,hi"), false);
  assert.equal(isSafePromoUrl("//evil.example"), false);
});

test("promo-slots: validates optional custom #RRGGBB background colors", () => {
  assert.equal(isValidBgHex(""), true);
  assert.equal(isValidBgHex("#4f46e5"), true);
  assert.equal(isValidBgHex("#AABBCC"), true);
  assert.equal(isValidBgHex("red"), false);
  assert.equal(isValidBgHex("#fff"), false);
  assert.equal(isValidBgHex("url(javascript:1)"), false);
});

test("promo-slots: filters by enabled, non-empty fields, and locale across up to 5 slots", () => {
  const rows = [
    { slot_number: 1 as const, enabled: true, badge: "Course", highlight: "-20%", theme: "indigo" as const, bg_hex: "", title: "AI Career", subtitle: "Cohort", url: "https://artanovskaya.com/course", locale: "all" as const, updated_at: "" },
    { slot_number: 2 as const, enabled: true, badge: "Club", highlight: "", theme: "dark" as const, bg_hex: "", title: "RU Club", subtitle: "", url: "https://artanovskaya.com/ru", locale: "ru" as const, updated_at: "" },
    { slot_number: 3 as const, enabled: false, badge: "Offer", highlight: "", theme: "emerald" as const, bg_hex: "", title: "Disabled", subtitle: "", url: "https://artanovskaya.com/tool", locale: "all" as const, updated_at: "" },
    { slot_number: 4 as const, enabled: true, badge: "Tool", highlight: "FREE", theme: "accent" as const, bg_hex: "", title: "Salary Tool", subtitle: "Free", url: "/indices", locale: "all" as const, updated_at: "" },
    { slot_number: 5 as const, enabled: true, badge: "Event", highlight: "LIVE", theme: "rose" as const, bg_hex: "#112233", title: "Webinar", subtitle: "Live Q&A", url: "https://artanovskaya.com/event", locale: "en" as const, updated_at: "" },
  ];
  assert.deepEqual(filterEnabledPromos(rows, "en").map((r) => r.slot_number), [1, 4, 5]);
  assert.deepEqual(filterEnabledPromos(rows, "ru").map((r) => r.slot_number), [1, 2, 4]);
});
