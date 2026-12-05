import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/ClosingAndFooter";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Architecture and setup reference for Wakeup Projects OS, Machine Gateway pairing, and No-AI / BYOK modes.",
  alternates: {
    canonical: "/docs",
  },
  openGraph: {
    title: "Documentation — Wakeup",
    description:
      "Architecture and setup reference for Wakeup Projects OS, Machine Gateway pairing, and No-AI / BYOK modes.",
    url: "/docs",
    type: "website",
  },
};

export default function DocsPage() {
  return (
    <div
      style={{ fontFamily: "var(--font-body)" }}
      className="min-h-screen w-full bg-[#F4F1EA] text-[#171916]"
    >
      <MarketingHeader />
      <main className="mx-auto max-w-[920px] border-x border-[#171916]/10 bg-[#F7F5EE] px-5 py-16 sm:px-10 sm:py-24">
        <p className="font-mono text-xs uppercase tracking-wider text-[#126B56]">
          Wakeup Documentation
        </p>
        <h1 className="mt-3 font-[family-name:var(--font-display)] text-4xl font-medium tracking-tight text-[#171916] sm:text-5xl">
          How Wakeup connects together
        </h1>
        <p className="mt-5 text-base leading-relaxed text-[#4C4F4A]">
          Overview of the three core parts of Wakeup: your workspace in the browser, optional Machine Control on Windows, and opt-in AI credentials.
        </p>

        <div className="mt-12 divide-y divide-[#171916]/12 border-y border-[#171916]/12">
          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              Projects OS, Focus &amp; Cockpit (⌘K)
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              After signing in with Google, Wakeup opens the modular grid workspace (<code className="font-mono text-xs text-[#171916]">/dashboard</code>). Create manual projects or link GitHub repositories, ping deployment health endpoints, capture tasks deterministically in the Focus Panel (with dates and <code className="font-mono text-xs text-[#171916]">@project</code> mentions), and press <code className="font-mono text-xs text-[#171916]">⌘K</code> / <code className="font-mono text-xs text-[#171916]">Ctrl+K</code> to run workspace commands.
            </p>
          </section>

          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              Machine Control &amp; Windows Pairing
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              Machine Control pairs a local Windows workstation to your browser session via the Wakeup Companion and Machine Gateway.
            </p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-[#4C4F4A]">
              <li>
                Run <code className="font-mono text-xs text-[#171916]">node wakeup-agent/index.js --pair</code> locally (or launch the Windows Companion) to mint a short-lived <code className="font-mono text-xs text-[#171916]">WKUP-</code> pairing code.
              </li>
              <li>
                Approve the code while signed in at{" "}
                <Link href="/pair" prefetch={false} className="underline decoration-[#126B56]/50 underline-offset-4 hover:text-[#126B56]">
                  /pair
                </Link>{" "}
                to bind the device&apos;s Ed25519 keypair to your account.
              </li>
              <li>
                Allowlisted actions include <code className="font-mono text-xs text-[#171916]">machine.snapshot</code>, <code className="font-mono text-xs text-[#171916]">ports.list</code>, <code className="font-mono text-xs text-[#171916]">processes.stop</code>, <code className="font-mono text-xs text-[#171916]">workspace.scan</code>, <code className="font-mono text-xs text-[#171916]">workspace.readTopicFiles</code>, <code className="font-mono text-xs text-[#171916]">workspace.launchScript</code>, and <code className="font-mono text-xs text-[#171916]">application.launch</code>.
              </li>
            </ul>
          </section>

          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              No-AI Mode &amp; BYOK Configuration
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              All accounts default to <code className="font-mono text-xs text-[#171916]">No-AI</code>. Open AI Settings inside the dashboard top bar whenever you want to switch to <code className="font-mono text-xs text-[#171916]">BYOK</code>, enter your Groq or OpenRouter key, choose provider priority (<code className="font-mono text-xs text-[#171916]">auto</code>, <code className="font-mono text-xs text-[#171916]">groq</code>, or <code className="font-mono text-xs text-[#171916]">openrouter</code>), and explicitly decide whether approved local workspace code can be shared.
            </p>
          </section>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
