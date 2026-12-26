import { POLICY, SITE } from "@aihot/site";
import copy from "@aihot/site/pages/terms.md?raw";
import { edgeTtl } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { prepareCopy } from "../lib/site-copy";
import { CopyPage, LegalFooterLinks } from "../features/copy/CopyPage";
import { metaT, useT } from "../lib/i18n";
import type { Screen } from "../components/shell/screens";
import { webModules } from "../site-modules";

export const handle: Screen = { tab: "me" };

const TERMS = prepareCopy(copy);

export function headers() {
  return edgeTtl(86_400);
}

export function meta() {
  const t = metaT("en");
  return pageMeta({ locale: "en", title: t("使用条款", "Terms"), description: POLICY.terms.description, path: "/terms", image: "/og/pages/terms.png" });
}

export default function TermsPage() {
  const t = useT();
  return (
    <CopyPage
      doc={TERMS.doc}
      rendered={TERMS.rendered}
      eyebrow={SITE.name}
      footer={
        <LegalFooterLinks
          links={[
            { to: "/privacy", label: t("隐私说明", "Privacy") },
            { to: "/agent", label: t("Agent 接入页", "Agent guide") },
            ...webModules().flatMap((m) => m.termsLinks ?? []),
          ]}
          note={`${t("使用条款", "Terms")} ${TERMS.doc.meta["Version"] ?? TERMS.doc.meta["版本"] ?? ""} · ${TERMS.doc.meta["Effective date"] ?? TERMS.doc.meta["生效日期"] ?? ""}`}
        />
      }
    />
  );
}
