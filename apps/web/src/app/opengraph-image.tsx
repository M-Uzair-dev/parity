import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Parity: your bills, checked against what you agreed';

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, color: '#17122b', background: 'linear-gradient(120deg, #f1f5f8 0%, #cfc6ff 45%, #a5d9fd 75%, #ffd0ab 100%)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, fontSize: 44, fontWeight: 600 }}>
        <svg viewBox="80 66 760 474" width="118" height="74" fill="#17122b"><path d="M85 535V390C85 232 188 120 300 98c70-13 130 12 172 64l223 373H582C530 455 470 355 410 355c-30 0-45 20-45 50v130h-92V390c0-70 42-107 112-107 40 0 70 15 97 45-42-60-72-138-127-156-95 18-180 108-180 218v145z" /><path d="M366 91c34-15 64-19 99-19 205 0 370 138 370 318v145h-90V390c0-120-115-230-275-238-24-34-60-55-104-61z" /></svg>
        Parity
      </div>
      <div style={{ fontSize: 88, lineHeight: 1.04, letterSpacing: -3, fontWeight: 600, maxWidth: 900 }}>Your bills, checked against what you agreed.</div>
    </div>,
    size,
  );
}
