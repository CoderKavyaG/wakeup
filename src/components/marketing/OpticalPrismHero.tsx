"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDown } from "lucide-react";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { PrismFocusNode, PrismPoster } from "./PrismCanvasStage";
import { MobileDesktopHandoff } from "./MobileDesktopHandoff";

const PrismCanvasStage = dynamic(
  () => import("./PrismCanvasStage").then((m) => m.PrismCanvasStage),
  {
    ssr: false,
    loading: () => <PrismPoster activeNode={null} />,
  }
);

const CONNECTIONS: {
  id: Exclude<PrismFocusNode, null>;
  title: string;
  desc: string;
}[] = [
  {
    id: "projects",
    title: "Projects & Focus",
    desc: "Repositories, tasks, and ideas organized in one project thread.",
  },
  {
    id: "machine",
    title: "Local machine",
    desc: "Paired Windows workstation synced safely to your browser.",
  },
  {
    id: "ai",
    title: "Optional AI",
    desc: "Deterministic No-AI mode by default, or bring your own API key.",
  },
];

export function OpticalPrismHero() {
  const [activeNode, setActiveNode] = useState<PrismFocusNode>(null);

  return (
    <section
      id="top"
      className="relative w-full border-b border-[#171916]/10"
      style={{
        background:
          "radial-gradient(110% 85% at 68% 36%, #F8F6F0 0%, #EFECE2 62%, #E7E3D7 100%)",
      }}
    >
      <div className="mx-auto max-w-[1320px] border-x border-[#171916]/8 px-4 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-5 pt-6 pb-10 sm:pt-10 sm:pb-14 md:grid md:grid-cols-12 md:items-center md:gap-8 md:py-14 lg:min-h-[calc(100svh-4rem)] lg:py-10 xl:py-16">
          {/* Left Column on Tablet/Desktop; CSS-contents on Mobile so Prism places between Intro & CTA above the fold */}
          <div className="contents md:col-span-7 md:block lg:col-span-6 lg:pr-6">
            {/* 1. Headline + Supporting Copy */}
            <div className="order-1">
              <p className="mb-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#126B56]">
                Developer Workspace · No-AI Default
              </p>
              <h1 className="font-[family-name:var(--font-display)] text-[2.2rem] font-medium leading-[1.0] tracking-[-0.038em] text-[#171916] sm:text-[3rem] md:text-[3.1rem] lg:text-[clamp(2.85rem,4.9vw,4.55rem)] lg:leading-[0.98]">
                <span>Build without</span>{" "}
                <span className="text-[#126B56]">losing the thread.</span>
              </h1>

              <p className="mt-3 max-w-lg text-[15px] leading-[1.52] text-[#4C4F4A] sm:mt-5 sm:text-[17px] sm:leading-[1.58]">
                Keep your projects, tasks and development machine connected in one workspace.
              </p>
            </div>

            {/* 3. Primary CTA + Product Tour + Mobile Desktop Handoff */}
            <div className="order-3 space-y-3.5 md:mt-7 lg:mt-8">
              <div className="flex flex-wrap items-center gap-3.5 sm:gap-5">
                <GoogleSignInButton
                  size="lg"
                  className="w-full justify-center sm:w-auto"
                />
                <a
                  href="#workspace"
                  className="group inline-flex min-h-[40px] items-center gap-2 border-b border-[#171916]/30 pb-1 text-[14.5px] font-medium text-[#171916] transition-colors hover:border-[#126B56] hover:text-[#126B56] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#126B56]"
                >
                  <span>See how it connects</span>
                  <ArrowDown className="h-3.5 w-3.5 transition-transform group-hover:translate-y-0.5" />
                </a>
              </div>
              <p className="text-[12px] text-[#5A5D57]">
                Early access · Requires a configured deployment with Google OAuth &amp; PostgreSQL.
              </p>

              {/* Mobile-specific clarity & share fallback */}
              <div className="md:hidden">
                <MobileDesktopHandoff variant="light" />
              </div>

              {/* Restrained Hairline Connection Index */}
              <div className="pt-4 md:pt-6 xl:pt-8">
                <div className="border-t border-[#171916]/12">
                  {CONNECTIONS.map((item) => {
                    const isLit = activeNode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveNode(item.id)}
                        onMouseLeave={() => setActiveNode(null)}
                        onFocus={() => setActiveNode(item.id)}
                        onBlur={() => setActiveNode(null)}
                        className={`flex w-full items-baseline justify-between gap-4 border-b border-[#171916]/10 py-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#126B56] focus-visible:ring-inset rounded-sm sm:py-3.5 ${
                          isLit ? "text-[#126B56]" : "text-[#171916] hover:text-[#126B56]"
                        }`}
                      >
                        <span className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[14px] font-medium sm:text-[14.5px]">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full transition-colors ${
                              isLit ? "bg-[#10B57E]" : "bg-[#171916]/25"
                            }`}
                          />
                          {item.title}
                        </span>
                        <span className="text-right text-[12.5px] text-[#5A5D57] sm:text-[13px]">
                          {item.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Studio Optical Prism Stage: Above the fold on Mobile, Right Column on Tablet/Desktop */}
          <div className="order-2 flex items-center justify-center md:order-none md:col-span-5 lg:col-span-6">
            <div className="relative aspect-square w-[212px] max-w-full sm:w-[270px] md:w-[310px] lg:w-[480px] xl:w-[560px]">
              <PrismCanvasStage activeNode={activeNode} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
