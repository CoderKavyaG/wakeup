import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Wakeup — Your day starts in one place";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function loadPublicImageDataUri(relativePath: string, mimeType: string) {
  const buffer = await readFile(join(process.cwd(), "public", relativePath));
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

async function loadOgFont(filename: string) {
  return readFile(join(process.cwd(), "src/app/_og-fonts", filename));
}

export default async function OpenGraphImage() {
  const [
    logoDataUri,
    workspaceShotUri,
    bricolageMedium,
    bricolageSemiBold,
    instrumentSerifItalic,
    plusJakartaRegular,
    plusJakartaSemiBold,
    jetBrainsMonoMedium,
  ] = await Promise.all([
    loadPublicImageDataUri("images/wakeup-logo-light.png", "image/png"),
    loadPublicImageDataUri("images/showcase/cockpit-overview.jpg", "image/jpeg"),
    loadOgFont("BricolageGrotesque-Medium.ttf"),
    loadOgFont("BricolageGrotesque-SemiBold.ttf"),
    loadOgFont("InstrumentSerif-Italic.ttf"),
    loadOgFont("PlusJakartaSans-Regular.ttf"),
    loadOgFont("PlusJakartaSans-SemiBold.ttf"),
    loadOgFont("JetBrainsMono-Medium.ttf"),
  ]);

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
          padding: "46px 56px 40px 56px",
          position: "relative",
          overflow: "hidden",
          fontFamily: "Plus Jakarta Sans",
        }}
      >
        {/* Subtle editorial emerald ambient glow matching the landing page */}
        <div
          style={{
            position: "absolute",
            top: -200,
            right: -110,
            width: 600,
            height: 600,
            borderRadius: 9999,
            background:
              "radial-gradient(circle, rgba(16,181,126,0.13) 0%, rgba(16,181,126,0.03) 48%, rgba(255,255,255,0) 72%)",
            display: "flex",
          }}
        />

        {/* Top Header: Real Wakeup Wordmark + Category Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <img
              src={logoDataUri}
              alt="Wakeup"
              width={144}
              height={38}
              style={{ objectFit: "contain" }}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 16px",
              borderRadius: 9999,
              background: "rgba(16, 181, 126, 0.08)",
              border: "1px solid rgba(14, 104, 78, 0.2)",
              fontFamily: "JetBrains Mono",
              fontSize: 12,
              fontWeight: 500,
              letterSpacing: 1.8,
              color: "#0E684E",
              textTransform: "uppercase",
            }}
          >
            <div
              style={{
                width: 7,
                height: 7,
                borderRadius: 9999,
                background: "#10B57E",
                display: "flex",
              }}
            />
            <span>Personal Developer OS</span>
          </div>
        </div>

        {/* Center Split: Editorial Headline (Left) + Dark Cockpit Workspace Frame (Right) */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 32,
            width: "100%",
            position: "relative",
          }}
        >
          {/* Left Column */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: "46%",
              gap: 22,
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
              }}
            >
              <span
                style={{
                  fontFamily: "Bricolage Grotesque",
                  fontSize: 64,
                  fontWeight: 600,
                  lineHeight: 1.02,
                  letterSpacing: -2.4,
                  color: "#111315",
                }}
              >
                Your day starts
              </span>
              <span
                style={{
                  fontFamily: "Instrument Serif",
                  fontStyle: "italic",
                  fontWeight: 400,
                  fontSize: 72,
                  lineHeight: 0.98,
                  letterSpacing: -1.4,
                  color: "#0E684E",
                  marginTop: 2,
                }}
              >
                in one place.
              </span>
            </div>

            <div
              style={{
                fontFamily: "Plus Jakarta Sans",
                fontWeight: 400,
                fontSize: 20,
                lineHeight: 1.52,
                color: "#4C4F4A",
                display: "flex",
              }}
            >
              Projects, focus, ideas, and your development machine — brought together in one personal operating system.
            </div>
          </div>

          {/* Right Column: Dark Cockpit Window Preview */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: "51%",
              borderRadius: 18,
              background: "#0d0d10",
              border: "1px solid rgba(17, 19, 21, 0.16)",
              boxShadow: "0 28px 64px -16px rgba(17, 19, 21, 0.30)",
              overflow: "hidden",
            }}
          >
            {/* Window Chrome Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: 34,
                padding: "0 14px",
                background: "#0a0a0f",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 9999,
                    background: "rgba(255,255,255,0.2)",
                    display: "flex",
                  }}
                />
                <div
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 9999,
                    background: "rgba(255,255,255,0.2)",
                    display: "flex",
                  }}
                />
                <div
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 9999,
                    background: "rgba(255,255,255,0.2)",
                    display: "flex",
                  }}
                />
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontFamily: "JetBrains Mono",
                  fontSize: 10,
                  fontWeight: 500,
                  color: "#8A8A93",
                  letterSpacing: 1.1,
                }}
              >
                <div
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 9999,
                    background: "#10B57E",
                    display: "flex",
                  }}
                />
                <span>WAKEUP OS · COCKPIT</span>
              </div>
            </div>

            {/* Real Full Cockpit Screenshot */}
            <div
              style={{
                display: "flex",
                width: "100%",
                height: 294,
                overflow: "hidden",
                background: "#070709",
              }}
            >
              <img
                src={workspaceShotUri}
                alt="Wakeup Cockpit"
                width={560}
                height={294}
                style={{
                  width: "100%",
                  height: 294,
                  objectFit: "cover",
                  objectPosition: "top center",
                }}
              />
            </div>
          </div>
        </div>

        {/* Bottom Architectural Strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            paddingTop: 18,
            borderTop: "1px solid rgba(17, 19, 21, 0.08)",
            fontFamily: "Plus Jakarta Sans",
            fontSize: 15,
            fontWeight: 400,
            color: "#5A5D57",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span>Projects OS</span>
            <span style={{ color: "rgba(17,19,21,0.22)" }}>·</span>
            <span>Focus Capture</span>
            <span style={{ color: "rgba(17,19,21,0.22)" }}>·</span>
            <span>Cockpit (Cmd+K)</span>
            <span style={{ color: "rgba(17,19,21,0.22)" }}>·</span>
            <span>Windows Companion</span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontFamily: "Plus Jakarta Sans",
              fontSize: 14,
              fontWeight: 600,
              color: "#0E684E",
            }}
          >
            No-AI Default · Optional BYOK
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        {
          name: "Bricolage Grotesque",
          data: bricolageMedium,
          style: "normal",
          weight: 500,
        },
        {
          name: "Bricolage Grotesque",
          data: bricolageSemiBold,
          style: "normal",
          weight: 600,
        },
        {
          name: "Instrument Serif",
          data: instrumentSerifItalic,
          style: "italic",
          weight: 400,
        },
        {
          name: "Plus Jakarta Sans",
          data: plusJakartaRegular,
          style: "normal",
          weight: 400,
        },
        {
          name: "Plus Jakarta Sans",
          data: plusJakartaSemiBold,
          style: "normal",
          weight: 600,
        },
        {
          name: "JetBrains Mono",
          data: jetBrainsMonoMedium,
          style: "normal",
          weight: 500,
        },
      ],
    }
  );
}
