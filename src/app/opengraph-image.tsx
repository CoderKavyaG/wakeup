import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#FFFFFF",
          color: "#111315",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "#0B0D0C",
              color: "#10B57E",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            wō
          </div>
          <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: -1, display: "flex" }}>
            wakeup
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 16,
              fontSize: 64,
              fontWeight: 600,
              lineHeight: 1.05,
              letterSpacing: -2,
            }}
          >
            <span>Your day starts</span>
            <span style={{ color: "#0E684E", fontStyle: "italic" }}>in one place.</span>
          </div>
          <div style={{ fontSize: 26, color: "#4C4F4A", display: "flex" }}>
            Projects, focus, ideas, and your development machine — in one personal operating system.
          </div>
        </div>

        <div style={{ fontSize: 20, color: "#5A5D57", display: "flex" }}>
          Projects OS · Focus Capture · Cockpit (Cmd+K) · No-AI Default · Windows Companion
        </div>
      </div>
    ),
    size
  );
}
