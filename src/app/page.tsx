import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { WorkstationHero } from "@/components/marketing/WorkstationHero";
import { WorkspaceShowcase } from "@/components/marketing/WorkspaceShowcase";
import { MachineArchitectureSection } from "@/components/marketing/MachineArchitectureSection";
import { AiControlSection } from "@/components/marketing/AiControlSection";
import {
  ClosingCtaSection,
  MarketingFooter,
} from "@/components/marketing/ClosingAndFooter";
import { BetaStatusToast } from "@/components/marketing/BetaStatusToast";
import { resolveCanonicalOrigin } from "@/lib/appOrigin";

export default function MarketingPage() {
  const origin = resolveCanonicalOrigin();
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: "Wakeup",
        url: origin,
      },
      {
        "@type": "Organization",
        name: "Wakeup",
        url: origin,
        sameAs: ["https://github.com/CoderKavyaG/wakeup"],
      },
      {
        "@type": "SoftwareApplication",
        name: "Wakeup Developer Workspace",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web, Windows",
        url: origin,
        description:
          "Developer workspace connecting projects, deterministic focus capture, Cockpit (Cmd+K), optional BYOK AI, and scoped Windows Machine Control.",
      },
    ],
  };

  return (
    <div
      style={{ fontFamily: "var(--font-body)", colorScheme: "light" }}
      className="min-h-screen w-full overflow-x-clip bg-white text-[#111315] selection:bg-[#10B57E]/20"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <MarketingHeader />
      <main>
        <WorkstationHero />
        <WorkspaceShowcase />
        <MachineArchitectureSection />
        <AiControlSection />
        <ClosingCtaSection />
      </main>
      <MarketingFooter />
      <BetaStatusToast />
    </div>
  );
}
