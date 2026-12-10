"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { WakeupLogo } from "./WakeupLogo";
import { MobileDesktopHandoff } from "./MobileDesktopHandoff";
import { WaitlistSignupForm } from "./WaitlistSignupForm";
import { focusHeroWaitlist } from "./waitlistFocus";

export function ClosingCtaSection() {
  return (
    <section className="w-full border-b border-black/[0.06] bg-white">
      <div className="mx-auto max-w-[1280px] px-4 py-24 text-center sm:px-8 lg:px-10 lg:py-32">
        <h2 className="mx-auto max-w-3xl font-[family-name:var(--font-display)] text-[clamp(2.25rem,4.6vw,3.9rem)] font-medium leading-[1.06] tracking-[-0.035em] text-[#111315]">
          Make room for{" "}
          <span className="font-[family-name:var(--font-editorial)] italic font-normal text-[#0E684E]">
            the work that matters.
          </span>
        </h2>
        <p className="mx-auto mt-5 max-w-lg text-[16px] leading-relaxed text-[#4C4F4A]">
          Wakeup brings your projects, focus, ideas, and local workspace together.
        </p>
        <div className="mt-9 flex justify-center">
          <WaitlistSignupForm source="closing_cta" inputId="closing-waitlist-email" className="w-full max-w-lg mx-auto text-left" />
        </div>
        <div className="mx-auto mt-8 max-w-md text-left md:hidden">
          <MobileDesktopHandoff variant="muted" />
        </div>
      </div>
    </section>
  );
}

export function MarketingFooter() {
  const footerRef = useRef<HTMLElement>(null);
  const rafRef = useRef<number | null>(null);
  const coordsRef = useRef({ x: 0, y: 0 });
  const prefersReducedMotion = useReducedMotion();
  const [makerOpen, setMakerOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openMakerCard = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setMakerOpen(true);
  };

  const scheduleCloseMakerCard = () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => setMakerOpen(false), 140);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (prefersReducedMotion || e.pointerType !== "mouse") return;
    const el = footerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    coordsRef.current = {
      x: Math.round(e.clientX - rect.left),
      y: Math.round(e.clientY - rect.top),
    };
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (!footerRef.current) return;
        footerRef.current.style.setProperty("--fx", `${coordsRef.current.x}px`);
        footerRef.current.style.setProperty("--fy", `${coordsRef.current.y}px`);
        footerRef.current.style.setProperty("--f-active", "1");
      });
    }
  };

  const handlePointerLeave = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (footerRef.current) {
      footerRef.current.style.setProperty("--f-active", "0");
    }
  };

  return (
    <footer
      ref={footerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ backgroundColor: "#0B0D0C" }}
      className="relative w-full bg-[#0B0D0C] pt-16 pb-10 text-[#FCFBF8] sm:pt-20"
    >
      {/* Pointer-reactive Emerald Spotlight + Subtle Architectural Grid */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            opacity: "var(--f-active, 0)",
            background:
              "radial-gradient(560px circle at var(--fx, 50%) var(--fy, 40%), rgba(16, 181, 126, 0.13), transparent 70%)",
          }}
        />
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            opacity: "var(--f-active, 0)",
            backgroundImage:
              "radial-gradient(rgba(98, 217, 178, 0.22) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
            maskImage:
              "radial-gradient(360px circle at var(--fx, 50%) var(--fy, 40%), black 0%, transparent 75%)",
            WebkitMaskImage:
              "radial-gradient(360px circle at var(--fx, 50%) var(--fy, 40%), black 0%, transparent 75%)",
          }}
        />
      </div>

      <div className="relative z-10 mx-auto max-w-[1280px] px-4 sm:px-8 lg:px-10">
        {/* Main Footer Grid: Single Clean Logo + 4 Link Columns */}
        <div className="grid grid-cols-1 gap-12 pb-14 md:grid-cols-12 md:gap-10">
          <div className="space-y-5 md:col-span-4">
            <Link
              href="/#top"
              aria-label="Back to top"
              className="inline-flex rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2]"
            >
              <WakeupLogo variant="on-dark" size="lg" />
            </Link>
            <p className="max-w-xs text-[14px] leading-relaxed text-[#A1A69E]">
              Your personal operating system for projects, daily focus, ideas, and paired local machines.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={focusHeroWaitlist}
                className="inline-flex min-h-[38px] items-center justify-center rounded-full bg-[#FAFBF9] px-4 py-1.5 text-[13.5px] font-medium text-[#0B0D0C] transition-colors hover:bg-[#62D9B2] cursor-pointer"
              >
                Join waitlist
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-4 md:col-span-8">
            <div>
              <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E948B]">
                Product
              </h3>
              <ul className="mt-4 space-y-3 text-[14px] text-[#D6D8D3]">
                <li>
                  <Link href="/#workspace" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Projects OS
                  </Link>
                </li>
                <li>
                  <Link href="/#workspace" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Focus capture
                  </Link>
                </li>
                <li>
                  <Link href="/#workspace" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Cockpit
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E948B]">
                Explore
              </h3>
              <ul className="mt-4 space-y-3 text-[14px] text-[#D6D8D3]">
                <li>
                  <Link href="/#machine" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Machine Gateway
                  </Link>
                </li>
                <li>
                  <Link href="/#machine" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Windows Companion
                  </Link>
                </li>
                <li>
                  <Link href="/#privacy" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    No-AI &amp; BYOK
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E948B]">
                Resources
              </h3>
              <ul className="mt-4 space-y-3 text-[14px] text-[#D6D8D3]">
                <li>
                  <Link href="/docs" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Documentation
                  </Link>
                </li>
                <li>
                  <Link href="/pair" prefetch={false} className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Pair machine
                  </Link>
                </li>
                <li>
                  <a
                    href="https://github.com/CoderKavyaG/wakeup"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]"
                  >
                    GitHub repository
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E948B]">
                Legal
              </h3>
              <ul className="mt-4 space-y-3 text-[14px] text-[#D6D8D3]">
                <li>
                  <Link href="/privacy" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="transition-colors hover:text-[#62D9B2] focus-visible:outline-none focus-visible:text-[#62D9B2]">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Clean Separated Bottom Bar + Maker Credit with Hover Profile Card */}
        <div className="flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-7 text-xs text-[#8E948B] md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span>© {new Date().getFullYear()} Wakeup · Personal Operating System</span>

            <div
              className="relative inline-flex items-center gap-2 text-[12.5px] text-[#A1A69E]"
              onMouseEnter={openMakerCard}
              onMouseLeave={scheduleCloseMakerCard}
              onKeyDown={(e) => {
                if (e.key === "Escape") setMakerOpen(false);
              }}
            >
              <Image
                src="/images/kavya-avatar.jpg"
                alt="Kavya Goel"
                width={22}
                height={22}
                className="h-[22px] w-[22px] shrink-0 rounded-full border border-white/20 object-cover"
              />
              <span>
                Built by{" "}
                <a
                  href="https://x.com/goelsahhab"
                  target="_blank"
                  rel="noopener noreferrer"
                  onFocus={openMakerCard}
                  onBlur={scheduleCloseMakerCard}
                  className="font-medium text-[#FAFBF9] underline decoration-[#FAFBF9]/60 underline-offset-4 transition-colors hover:text-[#62D9B2] hover:decoration-[#62D9B2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2] rounded-sm"
                >
                  Kavya Goel
                </a>
                , who loves conversations{" "}
                <ArrowUpRight className="inline h-3.5 w-3.5 text-[#8E948B]" aria-hidden="true" />
              </span>

              <AnimatePresence>
                {makerOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    role="dialog"
                    aria-label="Kavya Goel profile card"
                    onMouseEnter={openMakerCard}
                    onMouseLeave={scheduleCloseMakerCard}
                    style={{
                      backgroundColor: "#111413",
                      bottom: "calc(100% + 12px)",
                      left: 0,
                      zIndex: 40,
                    }}
                    className="absolute z-40 w-[292px] overflow-hidden rounded-2xl border border-white/15 bg-[#111413] text-left shadow-[0_24px_56px_-14px_rgba(0,0,0,0.9)]"
                  >
                    <div className="relative h-16 w-full overflow-hidden bg-[#181B1A]">
                      <Image
                        src="/images/kavya-banner.jpg"
                        alt="Kavya Goel profile banner"
                        width={584}
                        height={140}
                        className="h-full w-full object-cover object-center"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[#111413] via-[#111413]/25 to-transparent"
                      />
                    </div>
                    <div className="relative px-4 pb-4">
                      <div className="-mt-6 h-12 w-12 overflow-hidden rounded-full border-2 border-[#111413] bg-[#0B0D0C] shadow-md">
                        <Image
                          src="/images/kavya-avatar.jpg"
                          alt="Kavya Goel"
                          width={48}
                          height={48}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="mt-2.5 text-[15px] font-semibold text-[#FAFBF9]">
                        Kavya Goel
                      </div>
                      <div className="font-mono text-[11.5px] text-[#8E948B]">
                        @goelsahhab
                      </div>
                      <p className="mt-2 text-[12.5px] leading-relaxed text-[#D6D8D3]">
                        21 engineer, building stuff on internet
                      </p>
                      <a
                        href="https://x.com/goelsahhab"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3.5 inline-flex items-center gap-2 rounded-full bg-[#FAFBF9] px-3.5 py-1.5 text-[12px] font-medium text-[#0B0D0C] transition-colors hover:bg-[#62D9B2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2]"
                      >
                        <span className="font-bold">𝕏</span>
                        <span>View profile on X</span>
                      </a>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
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
