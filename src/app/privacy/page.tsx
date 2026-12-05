import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/ClosingAndFooter";

export const metadata: Metadata = {
  title: "Privacy & Data Handling",
  description:
    "How Wakeup handles Google OAuth identity, encrypted optional BYOK keys, workspace-code consent, and paired Windows machines.",
  alternates: {
    canonical: "/privacy",
  },
  openGraph: {
    title: "Privacy & Data Handling — Wakeup",
    description:
      "How Wakeup handles Google OAuth identity, encrypted optional BYOK keys, workspace-code consent, and paired Windows machines.",
    url: "/privacy",
    type: "website",
  },
};

export default function PrivacyPage() {
  return (
    <div
      style={{ fontFamily: "var(--font-body)" }}
      className="min-h-screen w-full bg-[#F4F1EA] text-[#171916]"
    >
      <MarketingHeader />
      <main className="mx-auto max-w-[920px] border-x border-[#171916]/10 bg-[#F7F5EE] px-5 py-16 sm:px-10 sm:py-24">
        <p className="font-mono text-xs uppercase tracking-wider text-[#126B56]">
          Wakeup Policy · Verified against application implementation
        </p>
        <h1 className="mt-3 font-[family-name:var(--font-display)] text-4xl font-medium tracking-tight text-[#171916] sm:text-5xl">
          Privacy &amp; Data Handling
        </h1>
        <p className="mt-5 text-base leading-relaxed text-[#4C4F4A]">
          Wakeup is an early-stage developer workspace. Below is an accurate summary of what data is stored, what runs locally, and what leaves your account when you enable optional features.
        </p>

        <div className="mt-12 divide-y divide-[#171916]/12 border-y border-[#171916]/12">
          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              1. Google Sign-In &amp; Workspace Data
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              Signing in uses Google OAuth via Auth.js (NextAuth). Wakeup stores your email address, display name, Google account identifier, avatar URL, and your created workspace records (projects, tasks, notes, ideas, links, layout preferences, and pairing metadata) in PostgreSQL (Neon).
            </p>
          </section>

          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              2. No-AI Default &amp; Optional BYOK Credentials
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              Every account starts in <code className="font-mono text-xs text-[#171916]">No-AI mode</code>, which performs zero outbound requests to external AI providers while keeping Projects OS, deterministic Focus capture, Cockpit search, and Machine Control active.
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              If you switch to BYOK mode and enter a Groq API key, OpenRouter API key, GitHub Personal Access Token, or Vercel API token, those credentials are encrypted with AES-256-GCM on the server before database storage and decrypted server-side only when executing actions you request. Bootstrap and token status APIs return boolean availability flags rather than raw secrets.
            </p>
          </section>

          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              3. Workspace-Code Consent &amp; Paired Machines
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              Sharing local workspace file context with BYOK AI features is disabled by default and requires toggling{" "}
              <code className="font-mono text-xs text-[#171916]">Workspace-code consent</code> on. The local companion agent explicitly skips{" "}
              <code className="font-mono text-xs text-[#171916]">.env*</code>,{" "}
              <code className="font-mono text-xs text-[#171916]">.agent-secret</code>,{" "}
              <code className="font-mono text-xs text-[#171916]">*.key</code>,{" "}
              <code className="font-mono text-xs text-[#171916]">*.pem</code>, <code className="font-mono text-xs text-[#171916]">node_modules</code>, and <code className="font-mono text-xs text-[#171916]">.git</code> when reading topic files inside registered workspaces.
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              Paired Windows machines authenticate using an Ed25519 device keypair protected on Windows using DPAPI, exchange scoped allowlisted commands through Machine Gateway, and can be revoked immediately from your workspace.
            </p>
          </section>

          <section className="py-7">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#171916]">
              4. Source Transparency &amp; Contact
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4C4F4A]">
              You can inspect the codebase directly at{" "}
              <a
                href="https://github.com/CoderKavyaG/wakeup"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#126B56]/50 underline-offset-4 hover:text-[#126B56]"
              >
                github.com/CoderKavyaG/wakeup
              </a>{" "}
              or review how features are configured on the{" "}
              <Link href="/docs" className="underline decoration-[#126B56]/50 underline-offset-4 hover:text-[#126B56]">
                documentation page
              </Link>.
            </p>
          </section>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
