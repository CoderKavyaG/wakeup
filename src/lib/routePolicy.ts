export const PUBLIC_ROUTES = new Set([
  "/",
  "/privacy",
  "/terms",
  "/docs",
  "/waitlist",
  "/waitlist/verify",
  "/waitlist/unsubscribe",
  "/robots.txt",
  "/sitemap.xml",
  "/opengraph-image",
]);

export const PROTECTED_ROUTE_PREFIXES = [
  "/dashboard",
  "/pair",
  "/admin",
  "/beta-access",
] as const;

export function isProtectedPageRoute(pathname: string): boolean {
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function sanitizeInternalNextPath(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) {
    return null;
  }
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded.startsWith("//") || decoded.startsWith("/\\")) {
      return null;
    }
    const parsed = new URL(trimmed, "https://wakeup.local");
    if (parsed.origin !== "https://wakeup.local") {
      return null;
    }
  } catch {
    return null;
  }
  return trimmed;
}

export type MiddlewareRouteDecision =
  | { action: "next" }
  | { action: "redirect"; destination: string };

/**
 * Evaluates page access cleanly without redirect cycles:
 * - Unauthenticated requests to protected prefixes redirect to `/?next=...`.
 * - Unknown public routes pass through so Next.js not-found.tsx serves a real 404.
 * - `/` never blindly redirects on JWT `isLoggedIn` alone because Edge middleware
 *   cannot inspect database `accessStatus` (`PENDING` / `SUSPENDED` / `REVOKED` / `ACTIVE`),
 *   preventing loops across `/`, `/dashboard`, and `/beta-access`.
 * - Only callers with verified active database access (`accessAllowed === true`) may
 *   opt into forwarding `/` -> `/dashboard`.
 */
export function evaluatePageRouteAccess(input: {
  pathname: string;
  search?: string;
  isLoggedIn: boolean;
  accessAllowed?: boolean;
}): MiddlewareRouteDecision {
  const { pathname, search = "", isLoggedIn, accessAllowed } = input;

  if (pathname.startsWith("/api")) {
    return { action: "next" };
  }

  if (isLoggedIn && accessAllowed === true && pathname === "/") {
    return { action: "redirect", destination: "/dashboard" };
  }

  if (isProtectedPageRoute(pathname) && !isLoggedIn) {
    const safeNext = sanitizeInternalNextPath(`${pathname}${search}`);
    if (safeNext) {
      const params = new URLSearchParams({ next: safeNext });
      return { action: "redirect", destination: `/?${params.toString()}` };
    }
    return { action: "redirect", destination: "/" };
  }

  return { action: "next" };
}
