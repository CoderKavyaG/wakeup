import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/ClosingAndFooter";
import { WaitlistSignupForm } from "@/components/marketing/WaitlistSignupForm";

export const metadata: Metadata = {
  title: "Join the Waitlist · Wakeup",
  description:
    "Request early access to Wakeup — a calm developer operating system for Projects, Focus, Ideas, and local Windows Machine Control.",
};

export default function WaitlistPage() {
  return (
    <div className="min-h-screen bg-white text-[#111315] flex flex-col">
      <MarketingHeader />
      <main className="flex-1 mx-auto w-full max-w-[780px] px-5 pt-32 pb-24 sm:px-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-[#F7F8F7] px-3.5 py-1 text-[11px] font-mono uppercase tracking-[0.12em] text-[#0E684E]">
          Private Beta Waitlist
        </div>

        <h1 className="mt-5 font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-medium tracking-tight text-[#111315]">
          Request early access to Wakeup.
        </h1>
        <p className="mt-4 text-[16px] leading-relaxed text-[#4C4F4A] max-w-2xl">
          Wakeup brings Projects, Focus, Ideas, and local Machine Control into one
          workspace with No-AI by default and optional BYOK keys. Invitations roll
          out gradually to keep onboarding reliable.
        </p>

        <div className="mt-8">
          <WaitlistSignupForm source="waitlist_page" />
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-black/[0.08] bg-[#F7F8F7] p-5">
            <h2 className="text-sm font-semibold text-[#111315]">Already invited?</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#4C4F4A]">
              Open the invitation link from your email or sign in with your approved
              Google account.
            </p>
            <Link
              href="/beta-access"
              className="mt-3 inline-flex text-[13px] font-medium text-[#0E684E] underline underline-offset-4"
            >
              Check account access
            </Link>
          </div>
          <div className="rounded-2xl border border-black/[0.08] bg-[#F7F8F7] p-5">
            <h2 className="text-sm font-semibold text-[#111315]">Follow the build</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#4C4F4A]">
              Connect with the creator on X at{" "}
              <a
                href="https://x.com/goelsahhab"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#0E684E] underline underline-offset-4"
              >
                @goelsahhab
              </a>{" "}
              for progress notes or DMs.
            </p>
          </div>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
