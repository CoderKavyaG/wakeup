import Link from "next/link";
import { WakeupLogo } from "./WakeupLogo";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { MobileNavDrawer } from "./MobileNavDrawer";

export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#171916]/10 bg-[#F4F1EA]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-3 border-x border-[#171916]/8 px-4 sm:px-8 lg:px-12">
        <Link
          href="/#top"
          aria-label="Wakeup home"
          className="inline-flex shrink-0 items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#126B56]"
        >
          <WakeupLogo variant="on-light" size="md" />
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center md:gap-5 lg:gap-8 text-[13.5px] lg:text-[14px] font-medium text-[#4C4F4A]"
        >
          <Link
            href="/#workspace"
            className="transition-colors hover:text-[#171916] focus-visible:outline-none focus-visible:text-[#171916]"
          >
            Workspace
          </Link>
          <Link
            href="/#machine"
            className="transition-colors hover:text-[#171916] focus-visible:outline-none focus-visible:text-[#171916]"
          >
            Machine
          </Link>
          <Link
            href="/#privacy"
            className="transition-colors hover:text-[#171916] focus-visible:outline-none focus-visible:text-[#171916]"
          >
            Control
          </Link>
          <Link
            href="/docs"
            className="transition-colors hover:text-[#171916] focus-visible:outline-none focus-visible:text-[#171916]"
          >
            Docs
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <GoogleSignInButton size="sm" mobileLabel="Sign in" />
          <MobileNavDrawer />
        </div>
      </div>
    </header>
  );
}
