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
    /** Localized names for the industry pack's source classes. */
    SELECTION_CLASS_NAME: Object.fromEntries(
      Object.entries(SELECTION.classes).map(([k, c]) => [
        k,
        k === "ecosystem"
          ? t("生态与基础设施", "Ecosystem & infrastructure")
          : k === "leaderboard"
            ? t("评测榜单", "Benchmark & leaderboard")
            : c.label,
      ]),
    ) as Record<string, string>,
    /** The industry pack's source classes, each with the threshold floor it sets. */
    SELECTION_CLASS_LABEL: Object.fromEntries(
      Object.entries(SELECTION.classes).map(([k, c]) => {
        const name = k === "ecosystem"
          ? t("生态与基础设施", "Ecosystem & infrastructure")
          : k === "leaderboard"
            ? t("评测榜单", "Benchmark & leaderboard")
            : c.label;
        return [k, `${name} (${t("门槛不低于 {n}", "min score {n}", { n: c.threshold })})`];
      }),
    ) as Record<string, string>,
    CAPABILITY_LABEL: {
      prefilter: t("精选预筛（是否属于这个行业，宽召回）", "Selection prefilter (domain relevance, high recall)"),
      score: t("精选评分（首票落入临界带时补第二票，按信源分级与类别的门槛）", "Selection scoring (second vote in critical band; per-tier & category thresholds)"),
      understand: t("内容理解（入选精选的标题、摘要、推荐理由，能看图时看首图）", "Content understanding (selected headline, summary, reason; inspects lead image)"),
      summarize: t("标题摘要（非精选文章的中文标题与摘要，与结构抽取同模型时合并输出）", "Headline & summary (unselected articles; merged when sharing structure model)"),
      wording: t("改用词（标题、摘要、理由用了本站不用的词时，只改这些词）", "Wording mend (replaces site-disallowed terms in title, summary, reason)"),
      structure: t("结构抽取（分类、标签、主体公司、事件事实，不写读者文字）", "Structure extraction (category, tags, entities, event facts; no reader copy)"),
      group: t("事件归组（编辑灰区仲裁、讨论帖归属、精选新增价值判断）", "Event grouping (gray-zone arbitration, thread assignment, incremental value)"),
      digest: t("事件综述", "Story digest"),
      report: t("周报月报的总述与主题（日报由规则算出，不用模型）", "Weekly & monthly report overview and themes (daily uses rules, no model)"),
      translate: t("翻译（精选全文和引用帖的中文；有英文版的站点还有标题、摘要、事件和报告的英文）", "Translation (full text & quotes; English titles, summaries, stories & reports)"),
      feedback: t("反馈筛选（读者反馈有没有内容，没有内容的不转发）", "Feedback triage (filters empty reader feedback before forwarding)"),
    } as Record<string, string>,
    NOTIFY_TARGET_LABEL: {
      "feishu-content-main": t("飞书内容主群", "Feishu Content (Main)"),
      "feishu-content-mirror": t("飞书内容镜像群", "Feishu Content (Mirror)"),
      "dingtalk-content-main": t("钉钉内容群", "DingTalk Content"),
      "feishu-reports": t("飞书日报、周报、月报", "Feishu Reports (Daily / Weekly / Monthly)"),
    } as Record<string, string>,
    formatActorName: (name: string) => (name === String.fromCharCode(0x7ba1, 0x7406, 0x5458) || name === "Admin" ? t("管理员", "Admin") : name),
  };
}
