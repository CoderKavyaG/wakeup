import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/ClosingAndFooter";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Wakeup handles Google OAuth identity, Neon workspace records, encrypted optional BYOK keys, workspace-code consent, and paired Windows machines.",
  alternates: {
    canonical: "/privacy",
  },
  openGraph: {
    title: "Privacy Policy — Wakeup",
    description:
      "How Wakeup handles Google OAuth identity, Neon workspace records, encrypted optional BYOK keys, workspace-code consent, and paired Windows machines.",
    url: "/privacy",
    type: "website",
  },
};

const TOC = [
  { id: "collect", num: "1", label: "Information we collect" },
  { id: "use", num: "2", label: "How we use information" },
  { id: "share", num: "3", label: "When we share information" },
  { id: "security", num: "4", label: "Security & retention" },
  { id: "rights", num: "5", label: "Your rights & choices" },
  { id: "transfers", num: "6", label: "Hosting & transfers" },
  { id: "children", num: "7", label: "Children" },
  { id: "connected", num: "8", label: "Connected services & Google" },
  { id: "changes", num: "9", label: "Changes to this policy" },
  { id: "contact", num: "10", label: "Contact" },
];

const PROCESSOR_ROWS = [
  {
    category: "Account identity",
    why: "Authenticate your private workspace via Google Sign-In",
    processor: "Google OAuth (Auth.js), Neon PostgreSQL",
  },
  {
    category: "Workspace records",
    why: "Store your projects, tasks, ideas, links, and layout preferences",
    processor: "Neon PostgreSQL",
  },
  {
    category: "Optional BYOK & integration keys",
    why: "Encrypt and decrypt user-supplied Groq, OpenRouter, GitHub, or Vercel keys on request",
    processor: "Wakeup Server (AES-256-GCM), Neon PostgreSQL",
  },
  {
    category: "Paired Windows machines",
    why: "Verify Ed25519 device signatures and relay allowlisted local commands",
    processor: "Machine Gateway, Neon PostgreSQL",
  },
  {
    category: "Hosting, rate limits & errors",
    why: "Serve the web application, prevent abuse, and diagnose crashes",
    processor: "Vercel, Upstash Redis, Sentry",
  },
  {
    category: "Public pageview & attribution analytics",
    why: "Measure aggregate traffic, campaign attribution (UTM/referrer), and product funnel milestones on public marketing pages without storing raw IP addresses, emails, or tokens (private workspace, admin, and token-bearing routes are excluded)",
    processor: "Vercel Web Analytics, Wakeup First-Party Analytics (PostgreSQL)",
  },
  {
    category: "Waitlist & beta email delivery",
    why: "Send waitlist confirmations, private-beta invitations, and founder updates",
    processor: "Resend",
  },
];

export default function PrivacyPage() {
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
              <nav aria-label="Privacy policy sections" className="mt-4">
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

          {/* Main Readable Policy Content */}
          <article className="max-w-2xl lg:col-span-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#0E684E]">
              Effective as of 6 December 2026
            </p>
            <h1 className="mt-3 font-[family-name:var(--font-display)] text-[2.4rem] font-medium leading-[1.06] tracking-[-0.032em] text-[#111315] sm:text-[3.1rem]">
              Privacy Policy
            </h1>
            <p className="mt-5 text-[16px] leading-[1.68] text-[#4C4F4A]">
              Wakeup is a personal operating system for organizing projects, daily focus, ideas, and local development machines.{" "}
              <strong className="font-semibold text-[#111315]">
                We do not sell your personal information, and we do not use your workspace notes or code to train AI models.
              </strong>
            </p>
            <p className="mt-3 text-[15px] leading-[1.65] text-[#5A5D57]">
              This policy describes what data Wakeup stores, how optional features behave when enabled, and how you can remove or revoke access at any time.
            </p>

            <div className="mt-12 divide-y divide-black/[0.08] border-t border-black/[0.08]">
              <section id="collect" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  1. Information we collect
                </h2>
                <h3 className="mt-4 text-sm font-semibold text-[#111315]">
                  Information you provide
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  <li>
                    Google Sign-In profile details: your email address, display name, Google account identifier, and avatar URL.
                  </li>
                  <li>
                    Workspace content you create: projects, tasks, ideas, notes, links, and dashboard layout preferences.
                  </li>
                  <li>
                    Optional user-supplied credentials: Groq, OpenRouter, GitHub, or Vercel tokens if you explicitly enter them in settings.
                  </li>
                  <li>
                    Paired machine metadata: device name, Ed25519 public key, and pairing approval records created when you pair via{" "}
                    <code className="font-mono text-xs text-[#111315]">/pair</code>.
                  </li>
                </ul>
                <h3 className="mt-5 text-sm font-semibold text-[#111315]">
                  Operational data collected automatically
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  <li>
                    Session cookies required by Auth.js to keep you signed in securely.
                  </li>
                  <li>
                    Request logs, rate-limiting counters, and error diagnostics needed to keep the service reliable and protected against abuse.
                  </li>
                  <li>
                    Aggregate pageview metrics via Vercel Web Analytics and privacy-preserving first-party attribution (pseudonymous visitor identifier cookie, UTM campaign tags, external referrer host, and non-PII funnel milestones) on public marketing pages; no raw IP addresses, email addresses, or verification/invite tokens are stored in analytics records, and authenticated workspace, admin, and token-bearing routes such as{" "}
                    <code className="font-mono text-xs text-[#111315]">/invite/*</code> and{" "}
                    <code className="font-mono text-xs text-[#111315]">/waitlist/verify</code> are excluded before any event is sent.
                  </li>
                </ul>
              </section>

              <section id="use" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  2. How we use information
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  We use each category of data solely to operate Wakeup&apos;s features:
                </p>
                <div className="mt-5 overflow-x-auto rounded-xl border border-black/[0.08]">
                  <table className="w-full border-collapse text-left text-[13.5px]">
                    <thead>
                      <tr className="border-b border-black/[0.08] bg-[#F7F8F7] font-mono text-[11px] uppercase tracking-wider text-[#5A5D57]">
                        <th className="px-4 py-3 font-medium">Information</th>
                        <th className="px-4 py-3 font-medium">Why we use it</th>
                        <th className="px-4 py-3 font-medium">Processed by</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06] text-[#4C4F4A]">
                      {PROCESSOR_ROWS.map((row) => (
                        <tr key={row.category}>
                          <td className="px-4 py-3 font-medium text-[#111315]">
                            {row.category}
                          </td>
                          <td className="px-4 py-3">{row.why}</td>
                          <td className="px-4 py-3 font-mono text-[12px] text-[#5A5D57]">
                            {row.processor}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section id="share" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  3. When we share information
                </h2>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  <li>
                    <strong className="font-medium text-[#111315]">Infrastructure providers:</strong>{" "}
                    Hosting, database, caching, and error-monitoring providers listed in Section 2 only process data to run Wakeup.
                  </li>
                  <li>
                    <strong className="font-medium text-[#111315]">User-enabled BYOK providers:</strong>{" "}
                    In <code className="font-mono text-xs text-[#111315]">No-AI mode</code> (the default), zero external AI requests are sent. If you enable BYOK and supply a Groq or OpenRouter key, prompts you trigger are sent to that provider under your key.
                  </li>
                  <li>
                    <strong className="font-medium text-[#111315]">Legal compliance:</strong>{" "}
                    When required by applicable law or to protect service security.
                  </li>
                </ul>
              </section>

              <section id="security" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  4. Security &amp; retention
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  User-supplied BYOK and integration tokens are encrypted with{" "}
                  <code className="font-mono text-xs text-[#111315]">AES-256-GCM</code>{" "}
                  before database storage; status endpoints return boolean availability flags rather than raw secrets. Paired Windows machines authenticate via an{" "}
                  <code className="font-mono text-xs text-[#111315]">Ed25519</code>{" "}
                  keypair protected on Windows using DPAPI.
                </p>
                <p className="mt-3 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Workspace records remain stored while your account is active. You can remove projects, tasks, saved keys, or paired devices directly inside Wakeup at any time, or request full account deletion via our contact channels below.
                </p>
              </section>

              <section id="rights" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  5. Your rights &amp; choices
                </h2>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  <li>Stay in <code className="font-mono text-xs text-[#111315]">No-AI mode</code> indefinitely with zero external AI calls.</li>
                  <li>Toggle <code className="font-mono text-xs text-[#111315]">Workspace-code consent</code> off at any time (disabled by default) to prevent BYOK AI features from reading local workspace files.</li>
                  <li>Revoke any paired Windows Companion immediately from Machine Control settings.</li>
                  <li>Request access to, correction of, or deletion of your stored account data.</li>
                </ul>
              </section>

              <section id="transfers" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  6. Hosting &amp; data transfers
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Wakeup runs on cloud infrastructure provided by Vercel and Neon PostgreSQL. Depending on deployment configuration and third-party providers you opt into (such as Groq or OpenRouter), data may be processed in regions where those infrastructure providers operate.
                </p>
              </section>

              <section id="children" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  7. Children
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Wakeup is not intended for anyone under the age of 18, and we do not knowingly collect personal data from children.
                </p>
              </section>

              <section id="connected" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  8. Connected services &amp; Google API Limited Use
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  When you pair a local Windows workspace, the companion explicitly skips sensitive files including{" "}
                  <code className="font-mono text-xs text-[#111315]">.env*</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">.agent-secret</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">*.key</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">*.pem</code>,{" "}
                  <code className="font-mono text-xs text-[#111315]">node_modules</code>, and{" "}
                  <code className="font-mono text-xs text-[#111315]">.git</code>.
                </p>
                <p className="mt-3 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  Wakeup&apos;s use and transfer of information received from Google APIs adheres to the{" "}
                  <a
                    href="https://developers.google.com/terms/api-services-user-data-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]"
                  >
                    Google API Services User Data Policy
                  </a>
                  , including the Limited Use requirements.
                </p>
              </section>

              <section id="changes" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  9. Changes to this policy
                </h2>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
                  As Wakeup evolves, we will update this page and revise the effective date at the top. You can also inspect the source repository at{" "}
                  <a
                    href="https://github.com/CoderKavyaG/wakeup"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]"
                  >
                    github.com/CoderKavyaG/wakeup
                  </a>
                  .
                </p>
              </section>

              <section id="contact" className="scroll-mt-28 py-8">
                <h2 className="font-[family-name:var(--font-display)] text-xl font-medium text-[#111315]">
                  10. Contact
                </h2>
                <div className="mt-4 rounded-xl border border-black/[0.08] bg-[#F7F8F7] p-5">
                  <div className="text-[14.5px] font-semibold text-[#111315]">
                    Kavya Goel · Wakeup
                  </div>
                  <p className="mt-1.5 text-[13.5px] text-[#4C4F4A]">
                    For privacy, deletion, or security questions, reach out on{" "}
                    <a
                      href="https://x.com/goelsahhab"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[#0E684E] underline underline-offset-4"
                    >
                      X (@goelsahhab)
                    </a>{" "}
                    or open an issue at{" "}
                    <a
                      href="https://github.com/CoderKavyaG/wakeup/issues"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[#0E684E] underline underline-offset-4"
                    >
                      GitHub Issues
                    </a>
                    .
                  </p>
                </div>
                <p className="mt-5 text-[13px] text-[#636660]">
                  See also{" "}
                  <Link href="/terms" className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]">
                    Terms of Service
                  </Link>{" "}
                  and{" "}
                  <Link href="/docs" className="underline decoration-[#0E684E]/50 underline-offset-4 hover:text-[#0E684E]">
                    Documentation
                  </Link>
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
