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
          background: "#F4F1EA",
          color: "#171916",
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
              borderRadius: 10,
              background: "#141413",
              color: "#10B57E",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            W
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
              fontSize: 62,
              fontWeight: 600,
              lineHeight: 1.05,
              letterSpacing: -2,
            }}
          >
            <span>Build without</span>
            <span style={{ color: "#126B56" }}>losing the thread.</span>
          </div>
          <div style={{ fontSize: 26, color: "#4C4F4A", display: "flex" }}>
            Keep your projects, tasks and development machine connected in one workspace.
          </div>
        </div>

        <div style={{ fontSize: 20, color: "#5A5D57", display: "flex" }}>
          Projects OS - Focus capture - Cockpit (Cmd+K) - No-AI default - Scoped Windows pairing
        </div>
      </div>
    ),
    size
  );
}
