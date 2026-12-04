"use client";

import Link from "next/link";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#070709] text-[#F4F4F5] flex items-center justify-center px-6">
      <div className="max-w-md w-full border border-white/10 bg-[#0d0d10] rounded-xl p-8 text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-red-400">Error</p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-sm text-white/60">
          An unexpected error occurred while rendering this view.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-white text-black px-4 py-2 text-sm font-medium hover:bg-white/90 transition-colors cursor-pointer"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white/80 hover:text-white transition-colors"
          >
            Return home
          </Link>
        </div>
      </div>
    </div>
  );
}
