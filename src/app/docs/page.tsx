import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/ClosingAndFooter";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Architecture and setup reference for Wakeup Projects OS, Focus capture, Cockpit (Cmd+K), Machine Gateway pairing, and No-AI / BYOK modes.",
  alternates: {
    canonical: "/docs",
  },
  openGraph: {
    title: "Documentation — Wakeup",
    description:
      "Architecture and setup reference for Wakeup Projects OS, Focus capture, Cockpit (Cmd+K), Machine Gateway pairing, and No-AI / BYOK modes.",
    url: "/docs",
    type: "website",
  },
};

const TOC = [
  { id: "workspace", num: "1", label: "Projects OS & Focus" },
  { id: "cockpit", num: "2", label: "Cockpit (⌘K)" },
  { id: "pairing", num: "3", label: "Machine Control & pairing" },
  { id: "ai-modes", num: "4", label: "No-AI default & BYOK" },
  { id: "security", num: "5", label: "Security boundaries" },
];

const ALLOWLISTED_ACTIONS = [
  "machine.snapshot",
  "ports.list",
  "processes.stop",
  "workspace.scan",
  "workspace.readTopicFiles",
  "workspace.launchScript",
  "application.launch",
];

export default function DocsPage() {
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
                Documentation
              </p>
              <nav aria-label="Documentation sections" className="mt-4">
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

          {/* Main Documentation Content */}
          <article className="max-w-2xl lg:col-span-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#0E684E]">
              System Reference
            </p>
            <h1 className="mt-3 font-[family-name:var(--font-display)] text-[2.4rem] font-medium leading-[1.06] tracking-[-0.032em] text-[#111315] sm:text-[3.1rem]">
              How Wakeup connects together
            </h1>
            <p className="mt-5 text-[16px] leading-[1.68] text-[#4C4F4A]">
              Reference for the three core layers of Wakeup: your browser workspace, optional Windows Machine Control, and opt-in BYOK intelligence.
            </p>

            <div className="mt-12 divide-y divide-black/[0.08] border-t border-black/[0.08]">
              <section id="workspace" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  1. Projects OS &amp; Focus Panel
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  After signing in with Google, Wakeup opens your modular workspace (<code className="font-mono text-xs text-[#111315]">/dashboard</code>). Create manual projects or link GitHub repositories, inspect deployment health, and capture tasks deterministically in the Focus Panel using natural dates and{" "}
                  <code className="font-mono text-xs text-[#111315]">@project</code> mentions.
                </p>
              </section>

              <section id="cockpit" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  2. Cockpit (⌘K / Ctrl+K)
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Press <code className="font-mono text-xs text-[#111315]">⌘K</code> (macOS) or{" "}
                  <code className="font-mono text-xs text-[#111315]">Ctrl+K</code> (Windows/Linux) anywhere inside the dashboard to switch projects, capture tasks, jump to Machine Control, or trigger workspace actions without leaving the keyboard.
                </p>
              </section>

              <section id="pairing" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  3. Machine Control &amp; Windows Pairing
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Machine Control pairs your local Windows workstation to your browser session via the Windows Companion and Machine Gateway:
                </p>
                <ol className="mt-4 list-decimal space-y-2.5 pl-5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  <li>
                    Run <code className="font-mono text-xs text-[#111315]">node wakeup-agent/index.js --pair</code> locally (or launch the Windows Companion) to mint a short-lived{" "}
                    <code className="font-mono text-xs text-[#111315]">WKUP-</code> pairing code.
                  </li>
                  <li>
                    Approve the code while signed in at{" "}
                    <Link href="/pair" prefetch={false} className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]">
                      /pair
                    </Link>{" "}
                    to bind the device&apos;s Ed25519 keypair to your account.
                  </li>
                  <li>
                    Only allowlisted scoped commands can run over the relay:
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {ALLOWLISTED_ACTIONS.map((action) => (
                        <code
                          key={action}
                          className="rounded-md border border-black/[0.08] bg-[#F7F8F7] px-2 py-1 font-mono text-[11.5px] text-[#111315]"
                        >
                          {action}
                        </code>
                      ))}
                    </div>
                  </li>
                </ol>
              </section>

              <section id="ai-modes" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  4. No-AI Default &amp; BYOK Configuration
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Every account defaults to <code className="font-mono text-xs text-[#111315]">No-AI</code>. Open AI Settings inside the dashboard top bar whenever you want to switch to{" "}
                  <code className="font-mono text-xs text-[#111315]">BYOK</code>, supply your Groq or OpenRouter key, choose provider priority (<code className="font-mono text-xs text-[#111315]">auto</code>, <code className="font-mono text-xs text-[#111315]">groq</code>, or <code className="font-mono text-xs text-[#111315]">openrouter</code>), and explicitly decide whether approved local workspace code can be shared.
                </p>
              </section>

              <section id="security" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  5. Security Boundaries
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  The local companion only inspects explicitly registered workspace directories and skips{" "}
                  <code className="font-mono text-xs text-[#111315]">.env*</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">.agent-secret</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">*.key</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">*.pem</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">node_modules</code>, and{" "}
                  <code className="font-mono text-xs text-[#111315]">.git</code>. Read the{" "}
                  <Link href="/privacy" className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]">
                    Privacy Policy
                  </Link>{" "}
                  and{" "}
                  <Link href="/terms" className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]">
                    Terms of Service
                  </Link>{" "}
                  for full details.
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
