import { ImageResponse } from "next/og";
import { MARK } from "@/components/Logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The home-screen icon. The phone rounds the corners itself. */
export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#17122b",
      }}
    >
      <svg
        viewBox="358 323 541 596"
        width="98"
        height="108"
        fill="#fff"
        fillRule="evenodd"
      >
        <path d={MARK} />
      </svg>
    </div>,
    size,
  );
}
