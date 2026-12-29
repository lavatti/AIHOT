// 站点身份和读者看得到的文案。换成你的行业时，先改这个文件。
// 网页和后端都读它；改完重新构建（docker compose up --build）即可生效。
// 域名不在这里：部署时用环境变量 SITE_URL 设置。

import type { Founder } from "@aihot/contracts/site-config";

/** 英文版（/en/…）上本站自己写的文案；不做英文版就保持 null，网站只有中文版。 */
export const ENGLISH = null;

/**
 * 日报、周报、月报什么时候出（北京时间，HH:mm）：日报收这个时间之前的 24 小时，周报在每个自然周之后的周一出，
 * 月报在每月 1 日出。排程、成刊时间窗口、缺期告警和所有提到时间的文案都读它（public/ 里的文件写占位
 * {{dailyTime}}、{{weeklyTime}}、{{monthlyTime}}）；排程每半小时检查一次，所以写整点或半点。
 */
export const EDITION_TIMES = { daily: "08:00", weekly: "10:00", monthly: "10:30" };

/** “每天 08:00”“每周一 10:00”“每月 1 日 10:30”：写进句子里的出刊时间。 */
export const EDITION_WHEN = {
  daily: `Daily at ${EDITION_TIMES.daily}`,
  weekly: `Mondays at ${EDITION_TIMES.weekly}`,
  monthly: `1st of each month at ${EDITION_TIMES.monthly}`,
};

export const SITE = {
  /** 站名：导航、页面标题、分享图、RSS、MCP、后台都用它。 */
  name: process.env.SITE_NAME || "LabourLens",
  /** Вторая строчка под логотипом (из .env SITE_SUBTITLE). */
  subtitle: process.env.SITE_SUBTITLE ?? "by Artanovskaya",
  /**
   * 行业词：拼进默认说法里，比如“AI 日报”“AI 动态”。
   * 改成“法律”“HR”“黄金”之类，页面上就会变成“法律日报”“法律动态”。
   */
  subject: process.env.SITE_SUBJECT || "Labour Market",
  /** 首页的完整标题（浏览器标签、搜索结果）。 */
  homeTitle: "LabourLens — Labour Market Intelligence",
  /** 主题目录页（/topics）的标题。 */
  topicsTitle: "LabourLens Topics: Workforce, Hiring & Policy",
  /** 反馈表单输入框里的示例。 */
  feedbackExample: "e.g. When searching for a keyword I expected...",
  /** 反馈页标题下面的一句话。 */
  feedbackLead: "Found a bug, want a feature, or spotted something off? Let us know.",
  /** 反馈表单邮箱框里的提示。 */
  feedbackEmailHint: "Leave your email if you'd like a reply",
  /** 一句话介绍：搜索引擎、分享卡片、RSS、llms.txt 会用。 */
  description: `Curated labour market updates, clustered into stories with a daily briefing at ${EDITION_TIMES.daily}.`,
  /** llms.txt 里一句话介绍下面的一段详细介绍（选填）。 */
  llmsIntro: null as string | null,
  /** 一行小字：分享图、海报下方。 */
  tagline: "Labour Market Intelligence",
  /** 搜索引擎读到的关键词（首页结构化数据）。 */
  keywords: ["Labour Market", "Workforce", "Hiring", "Policy"] as string[],
  /**
   * 搜索引擎站长平台的网站验证（选填）：meta 名 → 平台给的验证码，放在首页的 head 里。
   * 比如 "baidu-site-verification": "codeva-…"、"msvalidate.01": "…"。验证通过后也要留着，平台会定期复查。
   */
  siteVerification: {} as Record<string, string>,
  /** 网站开始收录的年份（结构化数据的时间范围，选填）。 */
  since: null as string | null,
  /** 界面语言（HTML lang、og:locale）。 */
  locale: "en",
  /** 站点默认时区（排程、日报时间窗口）。 */
  timezone: process.env.SITE_TIMEZONE || "UTC",
  /** 默认域名，只在没设置 SITE_URL 时使用。 */
  defaultUrl: "https://labourlens.artanovskaya.com",
  /** Documentation portal base URL (configurable via SITE_DOCS_URL env var). */
  docsUrl: (process.env.SITE_DOCS_URL || "https://labourlens.artanovskaya.com").replace(/\/+$/, ""),
  /** Public community, author, support, and documentation links (shown on /about and /admin/settings). */
  communityLinks: [
    {
      id: "linkedin",
      labelEn: "LinkedIn",
      labelRu: "LinkedIn",
      descEn: "Follow the founder & project updates",
      descRu: "Профиль автора и обновления проекта",
      url: "https://www.linkedin.com/in/artanovskaya/",
    },
    {
      id: "community",
      labelEn: "Community",
      labelRu: "Сообщество",
      descEn: "Discussions with the team managing LabourLens",
      descRu: "Сообщество, которое управляет проектом",
      url: "https://community.artanovskaya.com",
    },
    {
      id: "support",
      labelEn: "Support",
      labelRu: "Поддержка",
      descEn: "Direct help desk and feedback portal",
      descRu: "Персональная поддержка и обращения",
      url: "https://support.artanovskaya.com/",
    },
    {
      id: "docs",
      labelEn: "Documentation",
      labelRu: "Документация",
      descEn: "Guides, methodology, API, and design standards",
      descRu: "Гайды, методология, API и дизайн-система",
      url: (process.env.SITE_DOCS_URL || "https://labourlens.artanovskaya.com").replace(/\/+$/, ""),
    },
  ] as const,
  /** 标准图标（favicon.ico、icon.png、icon-192.png、apple-icon.png、logo.svg）以外也放在网站根目录的图标，site/brand/ 里的文件名（选填）；manifest.webmanifest 或外站引用了它们时用。 */
  rootIcons: ["favicon-16x16.png", "favicon-32x32.png", "og-card-default.png"] as string[],
  /**
   * MCP 工具名的前缀（小写字母、数字、下划线），工具会叫 myhot_get_latest、myhot_search……
   * 已经有人接入后就不要再改。
   */
  mcpPrefix: "labourlens",
  /**
   * 公开接口（MCP、OpenAPI、llms.txt）的版本号，只升不降。
   * 改了接口里已有的字段或含义时升主版本，并在部署说明里写清。
   */
  interfaceVersion: "4.0.0",
  /** 对外联系邮箱（选填）：llms.txt 和给 Agent 的使用说明里会写。 */
  contactEmail: null as string | null,
  /** 关于页底部的一行小字（选填）。 */
  footerNote: null as string | null,
  /** 中国大陆网站的 ICP 备案号（选填），填了就显示在侧栏底部和“我的”页底部，并链接到工信部备案系统。 */
  icp: null as string | null,
  /** 中国大陆网站的公安备案信息（选填），填了显示在侧栏底部和“我的”页底部。 */
  psb: null as string | null,
  /** 源码的 GitHub 仓库地址（选填），填了就在侧栏底部和“我的”页底部显示“GitHub 开源”。 */
  github: null as string | null,
  /** 页脚的“由 X 驱动”（选填）：填了就在侧栏底部和“我的”页底部显示，链到它的网址。 */
  poweredBy: (process.env.SITE_POWERED_BY_NAME
    ? { name: process.env.SITE_POWERED_BY_NAME, url: process.env.SITE_POWERED_BY_URL || "https://artanovskaya.com" }
    : { name: "Artanovskaya", url: "https://artanovskaya.com" }) as { name: string; url: string } | null,
  /** 结构化数据里的网站运营者（搜索引擎用）。 */
  organization: {
    name: "LabourLens",
    /** 创始人（选填）。 */
    founder: null as Founder | null,
  },
  /** 抓取信源时报上的名字和版本（User-Agent 里用），不要冒用别的站。 */
  crawlerName: "LabourLensBot/1.0",
} as const;

/** 使用规则和隐私说明两页（正文在 pages/ 里）。 */
export const POLICY = {
  terms: {
    /** 页面名：导航、页脚、页面标题都用它。 */
    name: "Terms",
    description: "Terms of use for this site, RSS, public API, and MCP.",
    /** llms.txt 里对这一页的一句说明（选填）。 */
    covers: null as string | null,
    /** Agent 接入页的 RSS、API 两栏各自提醒的使用规则（选填）。 */
    notes: null as null | { rss: string; api: string },
    /**
     * 讲清哪些用途要先取得授权的话（选填）：llms 接在 llms.txt“使用说明”的版权说明后面，
     * agent 写在给 Agent 的使用说明“使用规则”一节的开头。
     */
    license: null as null | { llms: string; agent: string },
    /**
     * 公开 API、RSS 和 OpenAPI 文件声明使用规则的响应头（选填）：原样附上，再加一个指向这一页的
     * Link 头（rel="terms-of-service"）；浏览器里的调用方也读得到它们。
     */
    headers: null as null | Record<string, string>,
  },
  privacy: {
    description: "How this site handles local browser storage, feedback submissions, and access logs.",
    /** llms.txt 里对这一页的一句说明（选填）。 */
    covers: null as string | null,
  },
  /**
   * X 帖子本身的文字和图片算不算全文：算的话，只在这篇允许站内全文时显示（信源允许全文、正文也取到了）；
   * 不算的话总是显示，和标题、摘要一样。
   */
  xPostIsFullText: true,
} as const;

/** 导航（电脑侧栏、手机底栏、“我的”页）。 */
export const NAV = {
  /**
   * 不放进导航的引擎入口，目前只支持热点榜（"/hot"）和主题（"/topics"）。页面照样能打开；原来回到它的返回按钮和链接改回精选，
   * 写 "/hot" 时首页也不放当前热点。
   */
  hidden: [] as Array<"/hot" | "/topics">,
};

/** 条目卡片和详情页上的几处说法和显示。 */
export const ITEM_COPY = {
  /** 模型写的那句理由叫什么：卡片、详情页、Markdown 导出、给 Agent 的回答和群推送都用它。 */
  reasonLabel: "Why it matters",
  /** 读者在网页和分享图上看不看得到 AI 评分。只管显示：公开 API 和 MCP 的数据照样带 score，后台照常显示。 */
  showScore: true,
};

/** 关于页的一张二维码卡片。 */
interface ContactCard {
  kind: string;
  title: string;
  note: string;
  /** 站外链接过的根目录文件名（选填），比如 qr-wechat.jpg：这个地址总是跳到现在的二维码。 */
  alias?: string;
}

/** 关于页的文案。数字（信源数、收录数、精选数、日报期数）来自站内实时统计，不用写在这里。 */
export const ABOUT = {
  kicker: `About ${SITE.name}`,
  /** 页面描述（搜索结果、分享卡片）。 */
  description: `About ${SITE.name}: ${SITE.description}`,
  /** 大标题：第一行正常颜色，第二行强调色。 */
  headline: ["Daily market signals,", "only what matters."] as [string, string],
  /** 标题下面的一段话。{sources} 会换成实时的信源数（两边自动加空格，所以 {sources} 两边不写空格）；统计没取到时换成 sourcesFallback。 */
  lead: `${SITE.name} monitors {sources} sources for you: fetching, clustering, scoring, and curating a daily briefing at ${EDITION_TIMES.daily}. Free, no sign-up required.`,
  sourcesFallback: "dozens of",
  /** 信源河动画下面的四个环节。 */
  steps: {
    collect: "Official blogs, media, and individual feeds are monitored; faster-updating sources are checked as often as every 15 minutes.",
    store: "Everything fetched is stored, related coverage is clustered into stories, and trending rankings are computed from there.",
    select: "Models check relevance and signal value, then generate titles, summaries, and reasons; marketing fluff and duplicates are filtered out.",
    publish: `Daily briefings at ${EDITION_TIMES.daily}, weekly digests on Mondays, and monthly roundups on the 1st.`,
  },
  /**
   * 作者块（选填），null 就不显示。
   * avatarSourceId：一个 X 账号信源的 id，头像取它的（选填）。
   * 二维码在后台“设置”里上传，或者放进 site/brand/contact/；没有二维码就不显示那张卡片。
   */
  maker: null as null | {
    name: string;
    avatarSourceId?: string | null;
    greeting: string[];
    wechat?: ContactCard;
    feishu?: ContactCard;
  },
  /** 页面底部的版权与下架说明，中间接“反馈页”的链接。 */
  copyright: [`${SITE.name} is an aggregation and reading index; original copyright belongs to each source. If you are a publisher seeking corrections, removal, or display changes, please`, "contact us."] as [string, string],
  /** 页面底部“使用规则”链接的锚点 id（选填）：外部文档写死过这个锚点就填上，以后不要改。 */
  termsAnchor: null as string | null,
} as const;

/** 后台页面上给管理员的提示（选填）。 */
export const ADMIN = {
  /** “反馈”页标题下的一行。 */
  feedbackNote: null as string | null,
  /** 确认框里补的一句本站规定：封禁反馈来源时。 */
  banNote: null as string | null,
  /** 确认框里补的一句本站规定：调整付费服务的请求上限时。 */
  budgetNote: null as string | null,
};

/** Agent 接入页的示例。 */
export const AGENT = {
  /** MCP 工具表里“搜索”一行：能搜什么、可以怎么问。 */
  search: { scope: "Search last 7 days by company, product, person, or topic", ask: "What has this company announced recently?" },
};

/** 日报、周报、月报版面上的说法。 */
export const REPORTS = {
  /** 报头下面的出版者一行。 */
  imprint: SITE.name.toUpperCase(),
  /** 报头旁边的一个词。 */
  motto: SITE.subject as string,
  /** 每种报告页面的描述（搜索结果、分享卡片），不带句号；llms.txt 介绍周报、月报时也用它。 */
  descriptions: {
    daily: `${SITE.name} Daily Briefing (${EDITION_WHEN.daily})`,
    weekly: `${SITE.subject} Weekly Roundup`,
    monthly: `${SITE.subject} Monthly Digest`,
  },
  /**
   * 一期里的一条怎么称呼（“4 件大事”）：没有头条时的标题（“这一天的 4 件 AI 大事”）、报头和往期目录的条数、
   * 周报月报没有总述时的那句话，以及订阅说明里的“按栏目分好的大事”都用它。
   */
  entry: { measure: "", noun: "stories" },
  /** 报头上其余几个数字后面的说法；精选数和日报期数在关于页、主题页也这样写。 */
  metricUnits: { sourcesCount: "sources", firstPartyEvents: "first-party releases", selectedCount: "curated", reportsCovered: "daily issues" },
  /** 报告分享图上“共几条”的说法。 */
  shareUnit: "stories",
  /** 日报时段内有资料经过评判、但没有新大事时的标题与导语。 */
  quiet: { title: "Quiet day — no major events", paragraph: `No major ${SITE.subject} events between {start} and {end}.` },
};

/** 运维告警（只发给站长）里随部署而变的几处说法。 */
export const ALERTS = {
  /** 多少分钟没有收录新文章就告警“网站停止收录新内容”（最多一天）；环境变量 ALERT_QUIET_MINUTES 优先。 */
  quietMinutes: 360,
  /** 编辑信源一直抓取成功、只是没有新文章时，多少分钟才告警（最多一天）。 */
  quietWhileFetchingMinutes: 720,
  /** 同一条告警里，“没有”后面补一句平时的收录量；null 就不写。 */
  usualFlow: null as string | null,
  /** worker 停了的告警里，怎么看它的日志。 */
  workerLogs: "Check worker logs (docker compose logs worker)",
};

/** 后台新建信源时的默认设置。 */
export const SOURCE_DEFAULTS = {
  /** 站内展示全文；false 时只显示摘要和原文链接。 */
  siteFulltext: false,
};

/**
 * 社区站的信源（填信源 id）：算热度时按发帖的账号计，一个账号算一个独立来源，而不是整个信源只算一个。
 * dev 是 dev.to 的文章流，hn 是 Hacker News 的帖子流。
 */
export const COMMUNITY_FEEDS: { dev: string[]; hn: string[] } = {
  dev: [],
  hn: [],
};

/** 各页分享图（/og/pages/*.png）上的文字。主题目录页的那张按主题数自动生成。 */
export const CARDS: Record<string, { kicker: string; title: string; subtitle: string; accent?: "hot" | "amber" }> = {
  site: { kicker: `${SITE.subject} Daily`, title: SITE.tagline, subtitle: SITE.description },
  all: { kicker: `All ${SITE.subject} News`, title: "Latest updates from every source in one place", subtitle: "Chronological feed across all sources, filterable by category and tag." },
  hot: { kicker: "Trending", title: "What the industry is discussing over the last 48 hours", subtitle: "Heat index, momentum, and contributing public sources.", accent: "hot" },
  daily: { kicker: `${SITE.subject} Daily`, title: `Daily at ${EDITION_TIMES.daily}, a concise briefing`, subtitle: `Key ${SITE.subject} developments from the past day.` },
  weekly: { kicker: `${SITE.subject} Weekly`, title: "A week of key stories at a glance", subtitle: "Main themes, notable releases, and discussions worth revisiting." },
  monthly: { kicker: `${SITE.subject} Monthly`, title: "A month in review", subtitle: "Monthly themes and key milestones." },
  about: { kicker: "About", title: `About ${SITE.name}`, subtitle: SITE.description },
  terms: { kicker: "Terms", title: `${SITE.name} Terms`, subtitle: "Usage scope for web, API, RSS, and MCP." },
  privacy: { kicker: "Privacy", title: `${SITE.name} Privacy`, subtitle: "How access logs, local browser storage, and feedback are handled." },
  changelog: { kicker: "Changelog", title: `${SITE.name} Changelog`, subtitle: "Features, improvements, announcements, and retirements." },
  feedback: { kicker: "Feedback", title: "Tell us how we can improve", subtitle: "Content, features, integrations, or publisher correction requests." },
  agent: { kicker: "For Agents", title: `Connect ${SITE.name} to your Agent`, subtitle: "MCP, RSS, and API — anonymous read-only access, no API key required." },
};

/** 公开接口的访问约定里随部署而变的几处：给 Agent 的使用说明、llms.txt 会写。 */
export const ACCESS = {
  /** 同一 IP 每分钟大约能请求多少次，超过会收到 429 并带 Retry-After（选填，由部署的反向代理限流）；null 表示不限流，说明里不提。 */
  ratePerMinute: null as number | null,
  /** 请写程序同步数据的人报上的 User-Agent（选填），写在 JSON 接口的说明后面。 */
  userAgent: null as string | null,
};

/** 这个部署自己的几处安排（选填）。 */
export const DEPLOYMENT = {
  /** 凭据分组文件（models.env、collectors.env……）默认放在哪个目录，相对仓库根目录；环境变量 AIHOT_CREDENTIALS_DIR 优先，都没有就只读环境变量。 */
  credentialsDir: null as string | null,
  /** 凭据分组的文件名（放在凭据目录下，选填）：没写的分组用“分组名.env”，比如 models.env。 */
  credentialFiles: {} as Partial<Record<string, string>>,
  /** 这个部署额外要求的凭据（[分组, 环境变量名]）；生产 API 启动时检查，默认没有额外要求。 */
  requiredSecrets: [] as const,
  /** 线上 api 收到的 Host（CDN 回源用的域名，选填）；本地开发时，网页开发服务器转给 api 的请求也换成它，和线上一致。 */
  originHost: null as string | null,
  /** 反向代理把没登录的后台访问转去登录时，用哪个请求头带上原来的地址（选填，登录后回到那里）。 */
  loginReturnHeader: null as string | null,
  /**
   * 图片代理从原站取图的流量上限：超过后没缓存的图先返回 503，等这一分钟或这一天过去，当天额度用完会进运营日报；
   * null 就不设上限。环境变量 IMGPROXY_UPSTREAM_MB_PER_MINUTE、IMGPROXY_UPSTREAM_GB_PER_DAY 优先。
   */
  imageUpstreamBudget: null as null | { mbPerMinute: number; gbPerDay: number },
  /**
   * 已实测应由服务器直接连接、不走出网代理（EGRESS_PROXY_URL）的域名，采集和图片共用（选填）。
   * 每次重定向重新按目标域名选路，直连仍检查实际连接地址。
   */
  directFetchHosts: [] as string[],
  /**
   * 精选评测（scripts/eval-selection.ts）不带参数时用的金标集：文件（相对仓库根目录）、抽样条数、只抽哪一份、门槛扫描范围。
   * null 就用 .data/gold.jsonl 的全部样本（最多 200 条），在 40–90 之间扫描。
   */
  selectionGold: null as null | { file: string; sample: number; split: string; sweep: [number, number] },
};

/** RSS 订阅源的说明里随站点而变的说法。 */
export const FEED_COPY = {
  /** “全部动态”源的说明里，除了未审内容、低相关条目、低分条目和已合并重复条目，还写明不含的内容（选填）。 */
  allLeavesOut: [] as string[],
};

/**
 * 公开接口（API、RSS、MCP）里和网页不同的类别（选填）。上线后不要改：接口参数和订阅地址里有类别的 key。
 * merge：并进另一类发布的类别，key 是行业包里的类别，值是它并进的类别（公开接口比网页少一类时用）；
 * feedLabels：分类 RSS 标题里的名字，替换行业包里的 feedLabel（并进了别的类别时，名字常常也要跟着改）。
 */
export const PUBLIC_CATEGORIES = {
  merge: {},
  feedLabels: {},
} as const;

/** “AI 日报”这类说法：行业词和名词之间，英文词加空格，中文词不加。 */
export function withSubject(noun: string): string {
  return /[A-Za-z0-9]$/.test(SITE.subject) ? `${SITE.subject} ${noun}` : `${SITE.subject}${noun}`;
}

/** “按主题看 AI”“往期 AI 日报”这类说法：行业词接在中文后面，英文词前加空格，中文词不加；noun 照 withSubject 接上。 */
export function subjectAfter(text: string, noun?: string): string {
  const gap = /^[A-Za-z0-9]/.test(SITE.subject) ? " " : "";
  return `${text}${gap}${noun ? withSubject(noun) : SITE.subject}`;
}



/**
 * 入口页在搜索结果里的标题：读者会搜的词放前面，页面自动在最后接上“ · 站名”（首页用 SITE.homeTitle）。
 * 日期一律是这一期、这一页内容的日期，不是今天的日期。换行业时把里面的说法一起换掉。
 */
export const SEO_TITLES = {
  /** 热点榜（/hot）。 */
  hot: `${SITE.subject} Hotlist: Top Events Today`,
  /** 全部动态（/all），不含搜索和筛选结果。 */
  all: `Latest ${SITE.subject} News: Live Updates`,
  /** Agent 接入页（/agent）。 */
  agent: `${SITE.subject} API, MCP & RSS: Connect Your Agent`,
  /** 关于页（/about）的完整标题，已含站名。 */
  about: `About ${SITE.name}: ${SITE.tagline}`,
  /** 日报、周报、月报的最新一期（/daily、/weekly、/monthly）；date 是这一期的日期：“11月7日”“10月26日—11月1日”“2026年10月”。 */
  latestReport: (kind: "daily" | "weekly" | "monthly", date: string): string =>
    ({ daily: `${SITE.subject} Daily: ${date}`, weekly: `${SITE.subject} Weekly: ${date}`, monthly: `${SITE.subject} Monthly: ${date}` })[kind],
  /** 主题页第一页：公司搜“最新消息”，方向和内容类型搜“最新进展”；updated 是最新一篇精选的日期（“11月7日”），没有时为 null。 */
  topic: (name: string, group: "company" | "field" | "genre", updated: string | null): string =>
    `${name} — ${group === "company" ? "Latest News & Updates" : "Latest Updates & Insights"}${updated ? ` (Updated ${updated})` : ""}`,
};
