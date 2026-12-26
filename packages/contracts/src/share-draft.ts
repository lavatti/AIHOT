export type SharePostLang = "en" | "ru" | "zh";

export function buildLinkedInDraft(
  lang: SharePostLang,
  title: string,
  summary?: string | null,
  sourceName?: string | null,
): string {
  const cleanSummary = (summary ?? "").trim();
  const src = (sourceName ?? "").trim();
  if (lang === "ru") {
    return [
      title,
      "",
      ...(cleanSummary ? [cleanSummary, ""] : []),
      ...(src ? [`Источник: ${src}`] : []),
      "Аналитика и первоисточник на LabourLens:",
      "#РынокТруда #HR #Найм #Карьера",
    ].join("\n");
  }
  if (lang === "zh") {
    return [
      title,
      "",
      ...(cleanSummary ? [cleanSummary, ""] : []),
      ...(src ? [`来源：${src}`] : []),
      "完整核验信号与原文链接（LabourLens）：",
      "#劳动力市场 #招聘趋势 #HR",
    ].join("\n");
  }
  return [
    title,
    "",
    ...(cleanSummary ? [cleanSummary, ""] : []),
    ...(src ? [`Source: ${src}`] : []),
    "Full verified signal & analysis on LabourLens:",
    "#LabourMarket #Hiring #WorkforceIntelligence #HR",
  ].join("\n");
}
