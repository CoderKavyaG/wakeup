import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#070709] text-[#F4F4F5] flex items-center justify-center px-6">
      <div className="max-w-md w-full border border-white/10 bg-[#0d0d10] rounded-xl p-8 text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-emerald-400">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-2 text-sm text-white/60">
          The page you requested does not exist or may have moved.
        </p>
        <div className="mt-6 flex items-center justify-center gap-4">
          <Link
            href="/"
            className="rounded-lg bg-white text-black px-4 py-2 text-sm font-medium hover:bg-white/90 transition-colors"
          >
            Home
          </Link>
          <Link
            href="/dashboard"
            className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white/80 hover:text-white hover:border-white/30 transition-colors"
          >
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
