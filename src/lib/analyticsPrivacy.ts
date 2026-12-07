import type { BeforeSendEvent } from "@vercel/analytics";

const PRIVATE_OR_TOKEN_PREFIXES = [
  "/invite",
  "/admin",
  "/dashboard",
  "/pair",
  "/beta-access",
  "/waitlist/verify",
  "/waitlist/unsubscribe",
  "/dev-test-login",
  "/dev-preview",
] as const;

export function filterAnalyticsEvent(event: BeforeSendEvent): BeforeSendEvent | null {
  try {
    const parsed = new URL(event.url, "https://wakeup.kavi.live");
    const pathname = parsed.pathname.toLowerCase();

    for (const prefix of PRIVATE_OR_TOKEN_PREFIXES) {
      if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
        return null;
      }
    }

    // Strip query parameters and hash fragments from public routes
    parsed.search = "";
    parsed.hash = "";
    return {
      ...event,
      url: `${parsed.origin}${parsed.pathname}`,
    };
  } catch {
    return null;
  }
}
