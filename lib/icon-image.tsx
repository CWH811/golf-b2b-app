import { ImageResponse } from "next/og";

// PWA icons are generated at request time instead of shipped as
// binary PNGs in public/: the deploy tooling that pushes this repo
// is text-only, so binary icon files cannot be committed through
// it. The route handlers under app/icons/*.png and
// app/apple-touch-icon.png serve these at the exact paths the
// manifest and layout already reference.
//
// Look matches the original icon artwork: a bold metallic "G"
// with a neon-green rim glow on dark concrete (#161719, the app
// theme color).

const BACKGROUND = "#161719";
const LETTER = "#d6d8db";
const GLOW = "#7ee83a";

export function makeIcon(size: number, maskable = false): ImageResponse {
  // Maskable icons get cropped to a circle/squircle by the OS, so
  // keep the letter inside the ~80% safe zone.
  const fontSize = Math.round(size * (maskable ? 0.52 : 0.72));
  const glow = Math.max(2, Math.round(size * 0.012));

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: BACKGROUND,
          backgroundImage:
            "radial-gradient(circle at 50% 38%, #26282c 0%, #161719 70%)",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize,
            fontWeight: 800,
            lineHeight: 1,
            color: LETTER,
            textShadow: `0 0 ${glow * 2}px ${GLOW}, 0 ${glow}px ${glow * 3}px rgba(126, 232, 58, 0.45)`,
          }}
        >
          G
        </div>
      </div>
    ),
    {
      width: size,
      height: size,
      headers: {
        "Cache-Control": "public, max-age=86400, immutable",
      },
    }
  );
}
