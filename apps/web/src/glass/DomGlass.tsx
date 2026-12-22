'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { displacementMap, type DisplacementMap } from './displacement-map';
import type { Body } from './optics';
import { GlassRenderer } from './renderer';

const MARGIN = 60;
const SHAPE: Pick<Body, 'bezel' | 'height' | 'profile'> = { bezel: 27, height: 40, profile: 3 };

/** Only Chromium can run an SVG filter on what is behind an element. Others claim support and draw nothing. */
const canBend = () => 'chrome' in window && CSS.supports('backdrop-filter', 'url(#a)');

function lightLayer(width: number, height: number): string {
  const canvas = document.createElement('canvas');
  const glass = GlassRenderer.create(canvas, { overlay: true });
  if (!glass) return '';
  const w = width + MARGIN * 2, h = height + MARGIN * 2;
  glass.resize(w, h, Math.min(devicePixelRatio, 2));
  glass.setBodies([{ x: w / 2, y: h / 2, halfWidth: width / 2, halfHeight: height / 2, radius: height / 2, reveal: 0, merge: 0, ...SHAPE }]);
  glass.render();
  const url = canvas.toDataURL();
  glass.dispose();
  return url;
}

/** Clear glass over the live page. No fill, no blur: light and shade are drawn, and Chromium bends what is behind. */
export function DomGlass({ className = '', children }: { className?: string; children: ReactNode }) {
  const id = `glass-${useId().replace(/[^\w-]/g, '')}`;
  const root = useRef<HTMLDivElement>(null);
  const [glass, setGlass] = useState<{ width: number; height: number; light: string; map: DisplacementMap | null }>();

  useEffect(() => {
    const el = root.current!;
    const build = () => {
      const width = Math.round(el.offsetWidth), height = Math.round(el.offsetHeight);
      if (!width || !height) return;
      setGlass({ width, height, light: lightLayer(width, height), map: canBend() ? displacementMap(width, height, SHAPE) : null });
    };
    const watch = new ResizeObserver(build);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const { map } = glass ?? {};
  const channel = (name: string, strength: number, matrix: string) => [
    <feDisplacementMap key={`${name}d`} in="SourceGraphic" in2="map" scale={map!.scale * strength} xChannelSelector="R" yChannelSelector="G" result={`${name}d`} />,
    <feColorMatrix key={name} in={`${name}d`} values={matrix} result={name} />,
  ];

  return (
    <div ref={root} data-glass className={`relative rounded-full ${className}`}>
      {glass && map && (
        <svg width="0" height="0" className="absolute" aria-hidden>
          <filter id={id} x="0" y="0" width={glass.width} height={glass.height} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map.href} x="0" y="0" width={glass.width} height={glass.height} result="map" />
            {channel('red', 0.96, '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0')}
            {channel('green', 1, '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0')}
            {channel('blue', 1.05, '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0')}
            <feBlend in="red" in2="green" mode="screen" result="rg" />
            <feBlend in="rg" in2="blue" mode="screen" />
          </filter>
        </svg>
      )}
      <div aria-hidden data-bending={map ? '' : undefined} className="absolute inset-0 rounded-full" style={map ? { backdropFilter: `url(#${id})` } : undefined} />
      <div aria-hidden className="pointer-events-none absolute" style={{ inset: -MARGIN, background: glass?.light ? `url(${glass.light}) 0 0 / 100% 100%` : undefined }} />
      <div className="relative">{children}</div>
    </div>
  );
}
