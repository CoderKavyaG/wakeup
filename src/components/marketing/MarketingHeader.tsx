"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { ChevronDown } from "lucide-react";
import { WakeupLogo } from "./WakeupLogo";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { MobileNavDrawer } from "./MobileNavDrawer";

const PRODUCT_ITEMS = [
  {
    href: "/#workspace",
    title: "Projects & Focus",
    desc: "Repos, tasks, notes, and daily priorities in one thread.",
  },
  {
    href: "/#machine",
    title: "Windows Companion",
    desc: "Local workstation status and scoped tools in your browser.",
  },
  {
    href: "/#workspace",
    title: "Mobile Companion",
    desc: "Quick capture, focus tasks, and project visibility on the go.",
  },
  {
    href: "/#privacy",
    title: "No-AI & BYOK",
    desc: "Deterministic by default with optional user-owned keys.",
  },
];

export function MarketingHeader() {
  const [productOpen, setProductOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!productOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProductOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setProductOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [productOpen]);

  return (
    <header
      className={`sticky top-0 z-40 w-full select-none transition-all duration-200 ${
        scrolled
          ? "border-b border-black/[0.08] bg-white/95 backdrop-blur-md shadow-[0_6px_24px_-16px_rgba(17,19,21,0.14)]"
          : "border-b border-transparent bg-white/90 backdrop-blur-sm"
      }`}
    >
      <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-8 lg:px-10">
        {/* Left: Brand Logo */}
        <Link
          href="/#top"
          aria-label="Wakeup home"
          className="inline-flex shrink-0 items-center rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
        >
          <span className="inline-flex md:hidden">
            <WakeupLogo variant="on-light" size="sm" />
          </span>
          <span className="hidden md:inline-flex">
            <WakeupLogo variant="on-light" size="md" />
          </span>
        </Link>

        {/* Center: Pill-Grouped Display Typography Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-1 rounded-full border border-black/[0.07] bg-[#F5F6F5] p-1 font-[family-name:var(--font-display)] text-[13.5px] font-medium tracking-[-0.015em] text-[#3F423E]"
        >
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setProductOpen((v) => !v)}
              aria-expanded={productOpen}
              aria-haspopup="menu"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E] ${
                productOpen
                  ? "bg-white text-[#111315] shadow-xs"
                  : "hover:bg-white/80 hover:text-[#111315]"
              }`}
            >
              <span>Product</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  productOpen ? "rotate-180 text-[#0E684E]" : "text-[#636660]"
                }`}
                aria-hidden="true"
              />
            </button>

            {productOpen && (
              <div
                role="menu"
                aria-label="Product capabilities"
                className="absolute left-0 top-full mt-3 w-[356px] rounded-2xl border border-black/[0.09] bg-white p-2.5 font-[family-name:var(--font-body)] shadow-[0_22px_48px_-16px_rgba(17,19,21,0.18)]"
              >
                <div className="px-3 pt-1 pb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#636660]">
                  Inside Wakeup OS
                </div>
                {PRODUCT_ITEMS.map((item) => (
                  <Link
                    key={item.title}
                    href={item.href}
                    role="menuitem"
                    onClick={() => setProductOpen(false)}
                    className="block rounded-xl px-3 py-2.5 transition-colors hover:bg-[#F5F6F5] focus-visible:bg-[#F5F6F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                  >
                    <div className="text-[13.5px] font-medium text-[#111315]">
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-[12px] leading-snug text-[#5A5D57]">
                      {item.desc}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link
            href="/#machine"
            className="rounded-full px-3.5 py-1.5 transition-all hover:bg-white/80 hover:text-[#111315] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
          >
            How it works
          </Link>
          <Link
            href="/#privacy"
            className="rounded-full px-3.5 py-1.5 transition-all hover:bg-white/80 hover:text-[#111315] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
          >
            Control
          </Link>
          <Link
            href="/docs"
            className="rounded-full px-3.5 py-1.5 transition-all hover:bg-white/80 hover:text-[#111315] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
          >
            Docs
          </Link>
        </nav>

        {/* Right: Log in + Primary CTA + Mobile Drawer */}
        <div className="flex shrink-0 items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => void signIn("google", { callbackUrl: "/dashboard" })}
            className="hidden lg:inline-flex items-center rounded-full px-3 py-1.5 font-[family-name:var(--font-display)] text-[13.5px] font-medium text-[#4C4F4A] transition-colors hover:text-[#111315] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E] cursor-pointer"
          >
            Log in
          </button>
          <GoogleSignInButton
            label="Open Wakeup"
            mobileLabel="Open Wakeup"
            showGoogleIcon={false}
            size="sm"
          />
          <MobileNavDrawer />
        </div>
      </div>
    </header>
  );
}
