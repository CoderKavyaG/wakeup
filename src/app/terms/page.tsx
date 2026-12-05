import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/ClosingAndFooter";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: "Terms of use for Wakeup Developer Workspace.",
  alternates: {
    canonical: "/terms",
  },
  openGraph: {
    title: "Terms of Use — Wakeup",
    description: "Terms of use for Wakeup Developer Workspace.",
    url: "/terms",
    type: "website",
  },
};

export default function TermsPage() {
  return (
    <div
      style={{ fontFamily: "var(--font-body)" }}
      className="min-h-screen w-full bg-[#F4F1EA] text-[#171916]"
    >
      <MarketingHeader />
      <main className="mx-auto max-w-[920px] border-x border-[#171916]/10 bg-[#F7F5EE] px-5 py-16 sm:px-10 sm:py-24">
        <p className="font-mono text-xs uppercase tracking-wider text-[#126B56]">
          Wakeup Developer Workspace
        </p>
        <h1 className="mt-3 font-[family-name:var(--font-display)] text-4xl font-medium tracking-tight text-[#171916] sm:text-5xl">
          Terms of Use
        </h1>
        <p className="mt-5 text-base leading-relaxed text-[#4C4F4A]">
          Wakeup is provided as an early-stage developer software product. By signing in or pairing a local workstation, you agree to the practical terms below.
        </p>

        <div className="mt-12 divide-y divide-[#171916]/12 border-y border-[#171916]/12">
          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              Your Workspace &amp; Third-Party Credentials
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              You retain ownership of the project notes, tasks, ideas, and code references you store in Wakeup. If you configure third-party API keys (Groq, OpenRouter, GitHub, Vercel), usage, quotas, and billing with those providers remain governed by your accounts with them.
            </p>
          </section>

          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              Local Companion Actions
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              Machine Control executes actions you initiate (such as inspecting registered project folders, listing listening ports, stopping a selected local process, or launching scripts) on machines you explicitly approve through{" "}
              <code className="font-mono text-xs text-[#171916]">/pair</code>. Only pair workstations you own or are authorized to administer, and revoke any device immediately if lost or compromised.
            </p>
          </section>

          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              Availability &amp; Questions
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              Wakeup is actively evolving and provided as-is without uptime guarantees or formal compliance certifications (such as SOC 2 or ISO 27001). See the{" "}
              <Link href="/privacy" className="underline decoration-[#126B56]/50 underline-offset-4 hover:text-[#126B56]">
                Privacy &amp; Data Handling
              </Link>{" "}
              page for technical storage details or report issues via{" "}
              <a
                href="https://github.com/CoderKavyaG/wakeup/issues"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#126B56]/50 underline-offset-4 hover:text-[#126B56]"
              >
                GitHub Issues
              </a>.
            </p>
          </section>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
