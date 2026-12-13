// Shared admin vocabulary, localized via Translate (t).
import { SELECTION } from "@aihot/industry/selection";
import type { Translate } from "@aihot/contracts/i18n";

export function adminLabels(t: Translate) {
  return {
    KIND_LABEL: {
      rss: "RSS",
      web_list: t("网页列表", "Web list"),
      json_list: "JSON",
      x_search: "X",
      mp_account: t("公众号", "WeChat MP"),
      external: t("外部上报", "External"),
    } as Record<string, string>,
    MODE_LABEL: {
      editorial: t("精选", "Editorial"),
      hot_signal: t("氛围", "Signal only"),
      isolated: t("不进新闻", "Isolated"),
    } as Record<string, string>,
    HEALTH_LABEL: {
      ok: t("正常", "Healthy"),
      degraded: t("不稳定", "Degraded"),
      failing: t("失败", "Failing"),
      paused: t("已暂停", "Paused"),
      unknown: t("未检查", "Unchecked"),
    } as Record<string, string>,
    VISIBILITY_LABEL: {
      public: t("公开", "Public"),
      "summary-only": t("仅摘要", "Summary only"),
      withdrawn: t("已下架", "Withdrawn"),
    } as Record<string, string>,
    FEEDBACK_STATUS: {
      new: t("新反馈", "New"),
      triaged: t("处理中", "Triaged"),
      replied: t("已回复", "Replied"),
      resolved: t("已解决", "Resolved"),
      spam: t("垃圾信息", "Spam"),
    } as Record<string, string>,
    FEEDBACK_KIND: {
      bug: "BUG",
      suggestion: t("建议", "Suggestion"),
      question: t("提问", "Question"),
      other: t("其他", "Other"),
    } as Record<string, string>,
    TIER_LABEL: {
      T1: "T1",
      T1_5: "T1.5",
      T2: "T2",
      EXCLUDE_MP: t("排除公众号", "Exclude WeChat MP"),
    } as Record<string, string>,
    /** The industry pack's source classes, each with the threshold floor it sets. */
    SELECTION_CLASS_LABEL: Object.fromEntries(
      Object.entries(SELECTION.classes).map(([k, c]) => [k, `${c.label} (${t("门槛不低于 {n}", "min score {n}", { n: c.threshold })})`]),
    ) as Record<string, string>,
  };
}
