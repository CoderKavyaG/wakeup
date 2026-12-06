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
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  return trimmed;
}

export type MiddlewareRouteDecision =
  | { action: "next" }
  | { action: "redirect"; destination: string };

/**
 * Evaluates page access without swallowing unknown public routes into a 302 redirect,
 * allowing Next.js not-found.tsx to serve a real 404 while keeping /dashboard & /pair gated.
 */
export function evaluatePageRouteAccess(input: {
  pathname: string;
  search?: string;
  isLoggedIn: boolean;
}): MiddlewareRouteDecision {
  const { pathname, search = "", isLoggedIn } = input;

  if (pathname.startsWith("/api")) {
    return { action: "next" };
  }

  if (isLoggedIn && pathname === "/") {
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
