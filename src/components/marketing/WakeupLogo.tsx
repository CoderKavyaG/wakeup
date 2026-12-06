import Image from "next/image";

interface WakeupLogoProps {
  variant?: "on-light" | "on-dark";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const ASPECT_RATIO = 815 / 216;

/**
 * Renders the tightly cropped, transparent Wakeup wordmark.
 * Uses dedicated dark-ink and light-ink PNG assets so there is never a background box.
 */
export function WakeupLogo({
  variant = "on-light",
  size = "md",
  className = "",
}: WakeupLogoProps) {
  const height = size === "sm" ? 24 : size === "lg" ? 40 : 36;
  const width = Math.round(height * ASPECT_RATIO);
  const src =
    variant === "on-dark"
      ? "/images/wakeup-logo-dark.png"
      : "/images/wakeup-logo-light.png";

  return (
    <span
      className={`inline-flex shrink-0 items-center select-none ${className}`}
      style={{ height, width }}
    >
      <Image
        src={src}
        alt="Wakeup"
        width={width}
        height={height}
        priority
        className="h-full w-full object-contain"
      />
    </span>
  );
}
