import { ImageResponse } from 'next/og';
import { MARK } from '@/components/Logo';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Parity: your bills, checked against what you agreed';

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, color: '#17122b', background: 'linear-gradient(120deg, #f1f5f8 0%, #cfc6ff 45%, #a5d9fd 75%, #ffd0ab 100%)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, fontSize: 44, fontWeight: 600 }}>
        <svg viewBox="358 323 541 596" width="64" height="70" fill="#17122b" fillRule="evenodd"><path d={MARK} /></svg>
        Parity
      </div>
      <div style={{ fontSize: 88, lineHeight: 1.04, letterSpacing: -3, fontWeight: 600, maxWidth: 900 }}>Your bills, checked against what you agreed.</div>
    </div>,
    size,
  );
}
