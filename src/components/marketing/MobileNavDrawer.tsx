"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X, ExternalLink } from "lucide-react";
import { MobileDesktopHandoff } from "./MobileDesktopHandoff";
import { focusHeroWaitlist } from "./waitlistFocus";

const SECTION_LINKS = [
  { href: "/#workspace", label: "Workspace & Focus", desc: "Projects OS, task capture, Cockpit" },
  { href: "/#machine", label: "Machine Control", desc: "Paired Windows companion & Gateway" },
  { href: "/#privacy", label: "Control & No-AI", desc: "Zero external LLM calls by default" },
];

const PAGE_LINKS = [
  { href: "/docs", label: "Documentation" },
  { href: "/pair", label: "Pair machine (sign in)", prefetch: false },
  { href: "/privacy", label: "Privacy & Data" },
  { href: "/terms", label: "Terms of Use" },
];

export function MobileNavDrawer() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  return (
    <div className="flex items-center md:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="mobile-marketing-menu"
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/15 bg-white text-[#111315] transition-colors hover:border-[#0E684E] hover:text-[#0E684E] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
      >
        {open ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
      </button>

      {open && (
        <div className="fixed inset-x-0 top-[72px] bottom-0 z-50 md:hidden">
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-[#111315]/35 backdrop-blur-xs"
          />
          <nav
            id="mobile-marketing-menu"
            aria-label="Mobile navigation"
            className="relative max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-b border-black/10 bg-white px-5 py-6 shadow-2xl"
          >
            <div className="space-y-1 divide-y divide-[#171916]/10 border-y border-[#171916]/10">
              {SECTION_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex flex-col py-3.5 text-left transition-colors hover:text-[#126B56]"
                >
                  <span className="text-[15px] font-medium text-[#171916]">
                    {item.label}
                  </span>
                  <span className="mt-0.5 text-[12px] text-[#5A5D57]">
                    {item.desc}
                  </span>
                </Link>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              {PAGE_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={item.prefetch}
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-[42px] items-center rounded-lg border border-[#171916]/12 bg-[#FCFBF8] px-3.5 py-2 text-[13px] font-medium text-[#171916] transition-colors hover:border-[#126B56] hover:text-[#126B56]"
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <a
              href="https://github.com/CoderKavyaG/wakeup"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="mt-3 flex min-h-[42px] items-center justify-between rounded-lg border border-[#171916]/12 bg-[#FCFBF8] px-3.5 py-2 text-[13px] font-medium text-[#171916] transition-colors hover:border-[#126B56] hover:text-[#126B56]"
            >
              <span>GitHub repository</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#5A5D57]" aria-hidden="true" />
            </a>

            <div className="mt-5 space-y-3">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  focusHeroWaitlist();
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#111315] px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#1f2326] cursor-pointer"
              >
                Join waitlist
              </button>
              <p className="text-center text-[11.5px] text-[#5A5D57]">
                Enter your email on the page to request early access.
              </p>
              <MobileDesktopHandoff variant="muted" compact />
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
