import Link from "next/link";
import { WakeupLogo } from "./WakeupLogo";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { MobileDesktopHandoff } from "./MobileDesktopHandoff";

const WORDMARK_WATERMARK_PATH =
  "M89,6h3v11h-3zM47,12h3v11h-3zM55,12h4v11h-4zM64,12h3v11h-3zM72,12h9v2h-9zM100,12h4v3h-4zM108,12h9v2h-9zM123,12h3v11h-3zM134,12h3v11h-3zM143,12h9v2h-9zM72,14h10v1h-10zM107,14h10v1h-10zM143,14h10v1h-10zM69,15h4v8h-4zM81,15h3v8h-3zM95,15h6v2h-6zM105,15h3v2h-3zM116,15h4v2h-4zM140,15h4v8h-4zM152,15h3v8h-3zM89,17h12v1h-12zM105,17h8v1h-8zM116,17h3v1h-3zM89,18h6v2h-6zM105,18h9v2h-9zM89,20h11v1h-11zM105,20h8v1h-8zM117,20h2v1h-2zM89,21h3v5h-3zM95,21h6v2h-6zM105,21h3v2h-3zM116,21h4v2h-4zM47,23h20v1h-20zM70,23h17v1h-17zM95,23h8v1h-8zM105,23h14v1h-14zM123,23h14v1h-14zM140,23h15v1h-15zM47,24h9v2h-9zM58,24h6v2h-6zM72,24h9v2h-9zM84,24h3v2h-3zM100,24h4v2h-4zM108,24h9v2h-9zM125,24h10v2h-10zM140,24h12v2h-12zM140,26h4v6h-4z";

export function ClosingCtaSection() {
  return (
    <section className="w-full bg-[#F4F1EA]">
      <div className="mx-auto max-w-[1320px] border-x border-[#171916]/10 px-5 py-24 text-center sm:px-8 lg:px-12 lg:py-32">
        <h2 className="mx-auto max-w-3xl font-[family-name:var(--font-display)] text-[clamp(2.4rem,4.8vw,4.15rem)] font-medium leading-[1.02] tracking-[-0.036em] text-[#171916]">
          Keep the thread across every project you build.
        </h2>
        <p className="mx-auto mt-5 max-w-lg text-[16.5px] leading-relaxed text-[#4C4F4A]">
          Sign in with Google to start in No-AI mode—no API key required.
        </p>
        <div className="mt-8 flex justify-center">
          <GoogleSignInButton size="lg" />
        </div>
        <p className="mt-3 text-xs text-[#5A5D57]">
          Early access · Hosted login requires configured Google OAuth and migrated PostgreSQL.
        </p>
        <div className="mx-auto mt-6 max-w-md text-left md:hidden">
          <MobileDesktopHandoff variant="muted" />
        </div>
      </div>
    </section>
  );
}

export function MarketingFooter() {
  return (
    <footer className="w-full bg-[#111310] pt-16 pb-10 text-[#FCFBF8] sm:pt-20 overflow-hidden">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 gap-12 border-b border-white/10 pb-14 md:grid-cols-12">
          <div className="space-y-4 md:col-span-5">
            <Link
              href="/#top"
              aria-label="Back to top"
              className="inline-flex rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2]"
            >
              <WakeupLogo variant="on-dark" size="md" />
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-[#A1A69E]">
              A developer workspace connecting projects, focused tasks, and paired Windows machines.
            </p>
            <div className="pt-2">
              <GoogleSignInButton variant="light" size="sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h3 className="text-xs font-medium text-[#9DA39A]">Workspace</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#D6D8D3]">
                <li>
                  <Link href="/#workspace" className="transition-colors hover:text-[#62D9B2]">
                    Projects OS
                  </Link>
                </li>
                <li>
                  <Link href="/#workspace" className="transition-colors hover:text-[#62D9B2]">
                    Focus capture
                  </Link>
                </li>
                <li>
                  <Link href="/#workspace" className="transition-colors hover:text-[#62D9B2]">
                    Cockpit
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-medium text-[#9DA39A]">Architecture</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#D6D8D3]">
                <li>
                  <Link href="/#machine" className="transition-colors hover:text-[#62D9B2]">
                    Machine Gateway
                  </Link>
                </li>
                <li>
                  <Link href="/#machine" className="transition-colors hover:text-[#62D9B2]">
                    Windows Companion
                  </Link>
                </li>
                <li>
                  <Link href="/#privacy" className="transition-colors hover:text-[#62D9B2]">
                    No-AI &amp; BYOK
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-medium text-[#9DA39A]">Resources</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#D6D8D3]">
                <li>
                  <a
                    href="https://github.com/CoderKavyaG/wakeup"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-[#62D9B2]"
                  >
                    GitHub repository
                  </a>
                </li>
                <li>
                  <Link href="/docs" className="transition-colors hover:text-[#62D9B2]">
                    Documentation
                  </Link>
                </li>
                <li>
                  <Link href="/pair" prefetch={false} className="transition-colors hover:text-[#62D9B2]">
                    Pair machine (sign in)
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Monumental Pixel Wordmark Watermark (exact traced vector geometry) */}
        <div className="pt-10">
          <svg
            viewBox="46 5 110 28"
            fill="none"
            aria-hidden="true"
            className="w-full max-w-[680px] opacity-[0.06] select-none"
          >
            <path d={WORDMARK_WATERMARK_PATH} fill="#FCFBF8" />
          </svg>

          <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 text-xs text-[#9DA39A] sm:flex-row sm:items-center">
            <span>Wakeup Developer Workspace</span>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/privacy" className="transition-colors hover:text-[#62D9B2]">
                Privacy
              </Link>
              <Link href="/terms" className="transition-colors hover:text-[#62D9B2]">
                Terms
              </Link>
              <Link href="/docs" className="transition-colors hover:text-[#62D9B2]">
                Docs
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function ClosingAndFooter() {
  return (
    <>
      <ClosingCtaSection />
      <MarketingFooter />
    </>
  );
}
