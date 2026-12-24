"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { displacementMap, type DisplacementMap } from "./displacement-map";
import type { Body } from "./optics";
import { GlassRenderer } from "./renderer";

const MARGIN = 60;
const SHAPE: Pick<Body, "bezel" | "height" | "profile"> = {
  bezel: 27,
  height: 40,
  profile: 3,
};

/** Only Chromium can run an SVG filter on what is behind an element. Others claim support and draw nothing. */
const canBend = () =>
  "chrome" in window && CSS.supports("backdrop-filter", "url(#a)");

/** Building a layer takes a few milliseconds, so sizes seen before are kept. */
const kept = new Map<string, unknown>();
function keep<T>(key: string, make: () => T): T {
  if (!kept.has(key)) {
    if (kept.size > 80) kept.clear();
    kept.set(key, make());
  }
  return kept.get(key) as T;
}

function lightLayer(width: number, height: number, radius: number): string {
  const canvas = document.createElement("canvas");
  const glass = GlassRenderer.create(canvas, { overlay: true });
  if (!glass) return "";
  const w = width + MARGIN * 2,
    h = height + MARGIN * 2;
  glass.resize(w, h, Math.min(devicePixelRatio, 2));
  glass.setBodies([
    {
      x: w / 2,
      y: h / 2,
      halfWidth: width / 2,
      halfHeight: height / 2,
      radius,
      reveal: 0,
      ...SHAPE,
    },
  ]);
  glass.render();
  const url = canvas.toDataURL();
  glass.dispose();
  return url;
}

/** Bending a very large area slows scrolling down. */
const TOO_LARGE = 1_600_000;

/**
 * Clear glass over the live page: light and shade are drawn, and Chromium bends what is behind.
 * `shine` swaps the drawn shading for bright white edges, for glass on a pale page.
 * `frost` blurs what is behind and whitens it, for labels that sit over running text.
 * `still` skips the bending: use it on smooth colour, where bending costs time and shows nothing.
 * A pill unless `radius` is given. Cards bend all colours in one pass, because three slow scrolling down. `tint` adds a little white where text sits on it.
 */
export function DomGlass({
  className = "",
  radius,
  tint = false,
  still = false,
  shine = false,
  frost = false,
  children,
}: {
  className?: string;
  radius?: number;
  tint?: boolean;
  still?: boolean;
  shine?: boolean;
  frost?: boolean;
  children: ReactNode;
}) {
  const id = `glass-${useId().replace(/[^\w-]/g, "")}`;
  const root = useRef<HTMLDivElement>(null);
  const [glass, setGlass] = useState<{
    width: number;
    height: number;
    light: string;
    map: DisplacementMap | null;
  }>();

  useEffect(() => {
    const el = root.current!;
    const build = () => {
      const width = Math.round(el.offsetWidth),
        height = Math.round(el.offsetHeight);
      if (!width || !height) return;
      const r = Math.min(radius ?? Infinity, width / 2, height / 2);
      setGlass({
        width,
        height,
        light: shine
          ? ""
          : keep(`light ${width} ${height} ${r}`, () =>
              lightLayer(width, height, r),
            ),
        map:
          !still && canBend() && width * height < TOO_LARGE
            ? keep(`map ${width} ${height} ${r}`, () =>
                displacementMap(width, height, SHAPE, r),
              )
            : null,
      });
    };
    const watch = new ResizeObserver(build);
    watch.observe(el);
    return () => watch.disconnect();
  }, [radius, still, shine]);

  const { map } = glass ?? {};
  const channel = (name: string, strength: number, matrix: string) => [
    <feDisplacementMap
      key={`${name}d`}
      in="SourceGraphic"
      in2="map"
      scale={map!.scale * strength}
      xChannelSelector="R"
      yChannelSelector="G"
      result={`${name}d`}
    />,
    <feColorMatrix key={name} in={`${name}d`} values={matrix} result={name} />,
  ];

  return (
    <div
      ref={root}
      data-glass
      className={`relative ${className}`}
      style={{ borderRadius: radius ?? 999 }}
    >
      {glass && map && (
        <svg width="0" height="0" className="absolute" aria-hidden>
          <filter
            id={id}
            x="0"
            y="0"
            width={glass.width}
            height={glass.height}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={map.href}
              x="0"
              y="0"
              width={glass.width}
              height={glass.height}
              result="map"
            />
            {radius === undefined ? (
              <>
                {channel(
                  "red",
                  0.96,
                  "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0",
                )}
                {channel("green", 1, "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0")}
                {channel(
                  "blue",
                  1.05,
                  "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0",
                )}
                <feBlend in="red" in2="green" mode="screen" result="rg" />
                <feBlend in="rg" in2="blue" mode="screen" />
              </>
            ) : (
              <feDisplacementMap
                in="SourceGraphic"
                in2="map"
                scale={map.scale}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            )}
          </filter>
        </svg>
      )}
      <div
        aria-hidden
        data-bending={map ? "" : undefined}
        data-still={still ? "" : undefined}
        className={`absolute inset-0 rounded-[inherit] ${frost ? "frost" : tint ? "tint" : ""}`}
        style={
          map
            ? { backdropFilter: `${frost ? "blur(7px) " : ""}url(#${id})` }
            : undefined
        }
      />
      {shine ? (
        <div aria-hidden className="shine" />
      ) : (
        <div
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            inset: -MARGIN,
            background: glass?.light
              ? `url(${glass.light}) 0 0 / 100% 100%`
              : undefined,
          }}
        />
      )}
      <div className="relative">{children}</div>
    </div>
  );
}
