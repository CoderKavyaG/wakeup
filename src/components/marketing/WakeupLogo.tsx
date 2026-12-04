interface WakeupLogoProps {
  variant?: "on-light" | "on-dark";
  size?: "sm" | "md";
  className?: string;
}

const WORDMARK_PATH =
  "M89,6h3v11h-3zM47,12h3v11h-3zM55,12h4v11h-4zM64,12h3v11h-3zM72,12h9v2h-9zM100,12h4v3h-4zM108,12h9v2h-9zM123,12h3v11h-3zM134,12h3v11h-3zM143,12h9v2h-9zM72,14h10v1h-10zM107,14h10v1h-10zM143,14h10v1h-10zM69,15h4v8h-4zM81,15h3v8h-3zM95,15h6v2h-6zM105,15h3v2h-3zM116,15h4v2h-4zM140,15h4v8h-4zM152,15h3v8h-3zM89,17h12v1h-12zM105,17h8v1h-8zM116,17h3v1h-3zM89,18h6v2h-6zM105,18h9v2h-9zM89,20h11v1h-11zM105,20h8v1h-8zM117,20h2v1h-2zM89,21h3v5h-3zM95,21h6v2h-6zM105,21h3v2h-3zM116,21h4v2h-4zM47,23h20v1h-20zM70,23h17v1h-17zM95,23h8v1h-8zM105,23h14v1h-14zM123,23h14v1h-14zM140,23h15v1h-15zM47,24h9v2h-9zM58,24h6v2h-6zM72,24h9v2h-9zM84,24h3v2h-3zM100,24h4v2h-4zM108,24h9v2h-9zM125,24h10v2h-10zM140,24h12v2h-12zM140,26h4v6h-4z";

/**
 * Pixel-faithful vector reproduction of the approved Wakeup logo artwork:
 * #141413 rounded-square icon, #10B57E emerald W mark, and bitmap-traced lowercase wordmark.
 */
export function WakeupLogo({
  variant = "on-light",
  size = "md",
  className = "",
}: WakeupLogoProps) {
  const height = size === "sm" ? 28 : 32;
  const width = Math.round((156 / 32) * height);

  const badgeFill = variant === "on-dark" ? "#1E211D" : "#141413";
  const badgeStroke = variant === "on-dark" ? "rgba(252,251,248,0.16)" : "none";
  const wordmarkFill = variant === "on-dark" ? "#FCFBF8" : "#171916";

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 156 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Wakeup"
      className={className}
    >
      <rect
        x="0.5"
        y="1"
        width="30"
        height="30"
        rx="6"
        fill={badgeFill}
        stroke={badgeStroke}
      />
      <path
        d="M7.5 10.4L11 20.4L15 13L19 20.4L22.5 10.4"
        stroke="#10B57E"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d={WORDMARK_PATH} fill={wordmarkFill} />
    </svg>
  );
}
