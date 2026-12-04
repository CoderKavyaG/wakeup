import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { OpticalPrismHero } from "@/components/marketing/OpticalPrismHero";
import { WorkspaceShowcase } from "@/components/marketing/WorkspaceShowcase";
import { MachineArchitectureSection } from "@/components/marketing/MachineArchitectureSection";
import { AiControlSection } from "@/components/marketing/AiControlSection";
import {
  ClosingCtaSection,
  MarketingFooter,
} from "@/components/marketing/ClosingAndFooter";

export default function MarketingPage() {
  return (
    <div
      style={{ fontFamily: "var(--font-body)" }}
      className="min-h-screen w-full overflow-x-clip bg-[#F4F1EA] text-[#171916] selection:bg-[#62D9B2]/35"
    >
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
