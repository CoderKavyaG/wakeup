import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/ClosingAndFooter";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms of service for Wakeup — Projects OS, Focus capture, optional BYOK credentials, and paired Windows Machine Control.",
  alternates: {
    canonical: "/terms",
  },
  openGraph: {
    title: "Terms of Service — Wakeup",
    description:
      "Terms of service for Wakeup — Projects OS, Focus capture, optional BYOK credentials, and paired Windows Machine Control.",
    url: "/terms",
    type: "website",
  },
};

const TOC = [
  { id: "service", num: "1", label: "Service description" },
  { id: "accounts", num: "2", label: "Accounts & security" },
  { id: "ownership", num: "3", label: "Data & ownership" },
  { id: "byok", num: "4", label: "BYOK & third-party keys" },
  { id: "companion", num: "5", label: "Machine Control & permissions" },
  { id: "availability", num: "6", label: "Availability & limitations" },
  { id: "termination", num: "7", label: "Termination & revocation" },
  { id: "contact", num: "8", label: "Contact" },
];

export default function TermsPage() {
  return (
    <div
      style={{ fontFamily: "var(--font-body)" }}
      className="min-h-screen w-full bg-white text-[#111315] selection:bg-[#10B57E]/20"
    >
      <MarketingHeader />

      <main className="mx-auto max-w-[1200px] px-4 py-16 sm:px-8 sm:py-20 lg:px-10 lg:py-24">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Sticky Left Table of Contents */}
          <aside className="lg:col-span-4">
            <div className="lg:sticky lg:top-28">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#0E684E]">
                On this page
              </p>
              <nav aria-label="Terms of service sections" className="mt-4">
                <ol className="space-y-2 border-l border-black/[0.08] pl-4 text-[13.5px]">
                  {TOC.map((item) => (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        className="flex items-baseline gap-2.5 text-[#5A5D57] transition-colors hover:text-[#111315] focus-visible:outline-none focus-visible:text-[#0E684E]"
                      >
                        <span className="font-mono text-[11px] text-[#8E948B]">
                          {item.num}
                        </span>
                        <span>{item.label}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            </div>
          </aside>

          {/* Main Terms Content */}
          <article className="max-w-2xl lg:col-span-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#0E684E]">
              Effective as of 6 December 2026
            </p>
            <h1 className="mt-3 font-[family-name:var(--font-display)] text-[2.4rem] font-medium leading-[1.06] tracking-[-0.032em] text-[#111315] sm:text-[3.1rem]">
              Terms of Service
            </h1>
            <p className="mt-5 text-[16px] leading-[1.68] text-[#4C4F4A]">
              Wakeup is an early-stage personal operating system for projects, daily focus, ideas, and optional Windows Machine Control. By signing in or pairing a local workstation, you agree to these terms.
            </p>

            <div className="mt-12 divide-y divide-black/[0.08] border-t border-black/[0.08]">
              <section id="service" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  1. Service description
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Wakeup provides a web workspace for managing projects, tasks, notes, and Cockpit navigation, together with an optional local Windows Companion and Machine Gateway relay.
                </p>
              </section>

              <section id="accounts" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  2. Accounts &amp; security
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Access to your private workspace uses Google Sign-In. You are responsible for maintaining the security of your Google account and any local machine paired to your Wakeup account.
                </p>
              </section>

              <section id="ownership" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  3. Data &amp; ownership
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  You retain full ownership of all project records, tasks, ideas, notes, and links you create in Wakeup. We claim no ownership over your content.
                </p>
              </section>

              <section id="byok" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  4. BYOK &amp; third-party credentials
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Every account starts in <code className="font-mono text-xs text-[#111315]">No-AI mode</code>. If you choose to supply third-party API keys (Groq, OpenRouter, GitHub, or Vercel), usage, quotas, rate limits, and billing with those providers remain governed by your agreements with them.
                </p>
              </section>

              <section id="companion" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  5. Machine Control &amp; Companion permissions
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Machine Control executes allowlisted actions you initiate (such as inspecting registered folders, listing listening ports, stopping a selected local process, or launching scripts) on devices you explicitly pair via{" "}
                  <code className="font-mono text-xs text-[#111315]">/pair</code>. Only pair workstations you own or are authorized to administer, and revoke any device immediately if lost or compromised.
                </p>
              </section>

              <section id="availability" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  6. Availability &amp; limitations
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Wakeup is actively evolving and is provided on an &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo; basis without uptime guarantees or formal compliance certifications (such as SOC 2 or ISO 27001).
                </p>
              </section>

              <section id="termination" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  7. Termination &amp; revocation
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  You may stop using Wakeup, delete saved tokens, or revoke paired devices at any time. We reserve the right to suspend accounts that abuse infrastructure or attempt unauthorized access.
                </p>
              </section>

              <section id="contact" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  8. Contact
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Review our{" "}
                  <Link href="/privacy" className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]">
                    Privacy Policy
                  </Link>{" "}
                  for data-handling details, or report questions and issues at{" "}
                  <a
                    href="https://github.com/CoderKavyaG/wakeup/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]"
                  >
                    GitHub Issues
                  </a>{" "}
                  or{" "}
                  <a
                    href="https://x.com/goelsahhab"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]"
                  >
                    @goelsahhab
                  </a>
                  .
                </p>
              </section>
            </div>
          </article>
        </div>
      </main>

      <MarketingFooter />
    </div>
  );
}
