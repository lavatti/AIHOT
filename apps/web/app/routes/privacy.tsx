import { POLICY, SITE } from "@aihot/site";
import copy from "@aihot/site/pages/privacy.md?raw";
import { edgeTtl } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { prepareCopy } from "../lib/site-copy";
import { CopyPage, LegalFooterLinks } from "../features/copy/CopyPage";
import { useT } from "../lib/i18n";
import type { Screen } from "../components/shell/screens";

export const handle: Screen = { tab: "me" };

const PRIVACY = prepareCopy(copy);

export function headers() {
  return edgeTtl(86_400);
}

export function meta() {
  return pageMeta({ locale: "en", title: PRIVACY.doc.title, description: POLICY.privacy.description, path: "/privacy", image: "/og/pages/privacy.png" });
}

export default function PrivacyPage() {
  const t = useT();
  return (
    <CopyPage
      doc={PRIVACY.doc}
      rendered={PRIVACY.rendered}
      eyebrow={SITE.name}
      footer={<LegalFooterLinks links={[{ to: "/terms", label: t("使用条款", "Terms") }, { to: "/feedback", label: t("反馈页", "Feedback page") }]} note={`${PRIVACY.doc.title} ${PRIVACY.doc.meta["Version"] ?? PRIVACY.doc.meta["版本"] ?? ""} · ${PRIVACY.doc.meta["Effective date"] ?? PRIVACY.doc.meta["生效日期"] ?? ""}`} />}
    />
  );
}
