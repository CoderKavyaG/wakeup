import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { OpticalPrismHero } from "@/components/marketing/OpticalPrismHero";
import { WorkspaceShowcase } from "@/components/marketing/WorkspaceShowcase";
import { MachineArchitectureSection } from "@/components/marketing/MachineArchitectureSection";
import { AiControlSection } from "@/components/marketing/AiControlSection";
import {
  ClosingCtaSection,
  MarketingFooter,
} from "@/components/marketing/ClosingAndFooter";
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
      style={{ fontFamily: "var(--font-body)" }}
      className="min-h-screen w-full overflow-x-clip bg-[#F4F1EA] text-[#171916] selection:bg-[#62D9B2]/35"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <MarketingHeader />
      <main>
        <OpticalPrismHero />
        <WorkspaceShowcase />
        <MachineArchitectureSection />
        <AiControlSection />
        <ClosingCtaSection />
      </main>
      <MarketingFooter />
    </div>
  );
}
