/**
 * Smoothly scrolls to the hero waitlist section and focuses the email input.
 * Falls back to navigating to "/#hero-waitlist" when invoked from another route (e.g. /docs).
 */
export function focusHeroWaitlist(): void {
  if (typeof window === "undefined") return;

  const input = document.getElementById("hero-waitlist-email") as HTMLInputElement | null;
  const container = document.getElementById("hero-waitlist");

  if (!input && !container) {
    window.location.href = "/#hero-waitlist";
    return;
  }

  (container ?? input)?.scrollIntoView({ behavior: "smooth", block: "center" });

  if (input) {
    window.setTimeout(() => {
      input.focus({ preventScroll: true });
    }, 80);
    window.setTimeout(() => {
      input.focus({ preventScroll: true });
    }, 420);
  }
}
