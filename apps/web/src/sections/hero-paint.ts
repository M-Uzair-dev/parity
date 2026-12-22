import { auditLines, formatMoney, priceFor, type BillLine, type Finding } from '@parity/pricing';
import { SAMPLE_INVOICE, SAMPLE_LINES, SAMPLE_RULES } from '@/content/sample-bill';
import type { Rect, Scene } from '@/glass/GlassScene';

export const SAMPLE_AUDIT = auditLines(SAMPLE_LINES, SAMPLE_RULES);
export const LENS_ROWS = 5;

const INK = '#17122b', SOFT = '#5a5474', RED = '#cc2431', DEEP_RED = '#8f1622', GREEN = '#1b7f50', AMBER = '#b97a00';
const TILT = (-4.5 * Math.PI) / 180;
const HEADER = 86, ROW = 50;

export type Row = { line: BillLine; finding: Finding | undefined; status: 'over' | 'match' | 'review'; agreedText: string; detail: [string, string] };

export const ROWS: Row[] = SAMPLE_LINES.map(line => {
  const finding = SAMPLE_AUDIT.findings.find(f => f.lineId === line.lineId);
  const rule = SAMPLE_RULES.find(r => r.charge === line.charge);
  const status = !finding ? 'match' : finding.difference === null ? 'review' : 'over';
  const agreed = finding ? finding.expectedAmount : rule ? priceFor(rule, line.billedQuantity) : null;
  const each = rule?.type === 'per_unit' ? ` / ${rule.unit}` : '';
  const detail: [string, string] = !rule || agreed === null
    ? ['Not in the contract', `Billed: ${formatMoney(line.billedTotal)}`]
    : finding?.reason === 'duplicate'
      ? ['Already billed', `Order ${line.orderId}`]
      : rule.type === 'per_unit'
        ? [`Agreed: ${formatMoney(rule.unitPrice)}${each}`, `Billed: ${formatMoney(line.billedTotal / line.billedQuantity)}${each}`]
        : [`Agreed: ${formatMoney(agreed)}`, `Billed: ${formatMoney(line.billedTotal)}`];
  return { line, finding, status, agreedText: agreed === null ? 'nothing agreed' : formatMoney(agreed), detail };
});

/** The invoice is drawn on a grid 440 units wide, or narrower on phones so its text stays readable. */
function grid(box: Rect) {
  const units = box.width < 380 ? 330 : 440;
  return { units, u: box.width / units };
}

/** Where the lens sits, in scene px, when it reads a row. Follows the tilt of the paper. */
export function lensPosition(box: Rect, row: number): { x: number; y: number; radius: number } {
  const { units, u } = grid(box);
  const radius = (units < 400 ? 94 : 104) * u;
  const dx = (units < 400 ? 84 : 12) * u - box.width / 2;
  const dy = (HEADER + ROW * (row + 0.5) + 20) * u - box.height / 2;
  return {
    x: box.x + box.width / 2 + dx * Math.cos(TILT) - dy * Math.sin(TILT),
    y: box.y + box.height / 2 + dx * Math.sin(TILT) + dy * Math.cos(TILT),
    radius,
  };
}

const family = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'sans-serif';

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [stop, share] of [[0, 1], [0.35, 0.72], [0.7, 0.2], [1, 0]] as const) g.addColorStop(stop, `rgba(${rgb},${alpha * share})`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Broad light with crisp wave edges. The edges give clear glass something to bend. */
export function paintLight(ctx: CanvasRenderingContext2D, { width: W, height: H }: Pick<Scene, 'width' | 'height'>) {
  const S = Math.max(W, H * 1.2), wide = W > 900;
  ctx.fillStyle = '#f1f5f8';
  ctx.fillRect(0, 0, W, H);
  glow(ctx, W * (wide ? 0.42 : 0.3), H * 0.12, S * 0.46, '180,166,250', 0.95);
  glow(ctx, W * (wide ? 0.72 : 0.9), H * 0.3, S * 0.42, '120,196,252', 0.95);
  glow(ctx, W * 0.92, H * 0.72, S * 0.36, '150,190,255', 0.7);
  glow(ctx, W * (wide ? 0.4 : 0.2), H * 0.84, S * 0.27, '255,190,140', 0.75);

  if (!wide) {
    // phones have the words on top of the light, so calm it there
    const calm = ctx.createLinearGradient(0, 0, 0, H * 0.5);
    calm.addColorStop(0, 'rgba(246,249,253,.72)');
    calm.addColorStop(0.65, 'rgba(246,249,253,.55)');
    calm.addColorStop(1, 'rgba(246,249,253,0)');
    ctx.fillStyle = calm;
    ctx.fillRect(0, 0, W, H * 0.5);
  }

  const wave = (points: number[], from: string, to: string, x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0 * W, y0 * H, x1 * W, y1 * H);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(points[0]! * W, points[1]! * H);
    for (let i = 2; i < points.length; i += 6) ctx.bezierCurveTo(points[i]! * W, points[i + 1]! * H, points[i + 2]! * W, points[i + 3]! * H, points[i + 4]! * W, points[i + 5]! * H);
    ctx.closePath();
    ctx.fill();
  };
  if (wide) wave([-0.02, -0.02, 0.1, -0.02, 0.2, -0.02, 0.285, -0.02, 0.17, 0.2, 0.19, 0.45, 0.3, 0.62, 0.2, 0.95, 0.1, 1, -0.02, 1.02], 'rgba(246,249,253,.96)', 'rgba(246,249,253,.35)', 0, 0.3, 0.3, 0.5);
  wave([1.02, 0.72, 0.88, 0.78, 0.78, 0.84, 0.7, 1.02, 0.8, 1.02, 0.9, 1.02, 1.02, 1.02], 'rgba(255,255,255,.62)', 'rgba(255,255,255,.05)', 0.78, 0.84, 1, 1);
  // two ribbons that run behind the navigation bar
  wave([-0.02, 0.93, 0.25, 0.8, 0.5, 1.0, 1.02, 0.86, 1.02, 0.95, 0.6, 1.06, 0.3, 0.9, 0.2, 0.86, 0.1, 0.94, -0.02, 1], 'rgba(255,178,132,.55)', 'rgba(126,170,255,.6)', 0.1, 0.9, 0.9, 0.9);
  wave([-0.02, 0.985, 0.3, 0.9, 0.55, 1.03, 1.02, 0.93, 1.02, 0.97, 1.02, 1, 1.02, 1.03, 0.7, 1.03, 0.3, 1.03, -0.02, 1.03], '#f1f5f8', '#f1f5f8', 0, 1, 1, 1);
}

function icon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, status: Row['status']) {
  ctx.fillStyle = status === 'over' ? RED : status === 'match' ? GREEN : AMBER;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineWidth = r * 0.24;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (status === 'match') { ctx.moveTo(x - r * 0.42, y + r * 0.02); ctx.lineTo(x - r * 0.1, y + r * 0.34); ctx.lineTo(x + r * 0.44, y - r * 0.32); ctx.stroke(); }
  else if (status === 'over') { ctx.moveTo(x, y - r * 0.5); ctx.lineTo(x, y + r * 0.08); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y + r * 0.48, r * 0.15, 0, 7); ctx.fill(); }
  else { ctx.arc(x, y - r * 0.18, r * 0.3, Math.PI, Math.PI * 2.35); ctx.lineTo(x, y + r * 0.16); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y + r * 0.52, r * 0.14, 0, 7); ctx.fill(); }
}

function thread(ctx: CanvasRenderingContext2D, points: [number, number][], rgb: string) {
  const [a, b, c, d] = points as [[number, number], [number, number], [number, number], [number, number]];
  ctx.save();
  ctx.shadowColor = `rgba(${rgb},1)`;
  ctx.shadowBlur = 12;
  for (const [w, alpha] of [[4, 0.35], [1.6, 1]] as const) {
    ctx.strokeStyle = w > 2 ? `rgba(${rgb},${alpha})` : 'rgba(255,255,255,.95)';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.bezierCurveTo(...b, ...c, ...d);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (const p of [a, d]) { ctx.beginPath(); ctx.arc(...p, 2.6, 0, 7); ctx.fill(); }
  ctx.restore();
}

/** The bill. With `revealed`, the paper around the active row shows what was agreed instead. */
export function paintInvoice(ctx: CanvasRenderingContext2D, box: Rect, active: number, revealed: boolean) {
  const { units, u } = grid(box);
  const height = box.height / u, sans = family('--font-grotesk'), print = family('--font-print');
  const text = (value: string, x: number, y: number, size: number, weight: number, color: string, font = sans, align: CanvasTextAlign = 'left') => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
  };

  ctx.save();
  ctx.translate(box.x + box.width / 2, box.y + box.height / 2);
  ctx.rotate(TILT);
  ctx.scale(u, u);
  ctx.translate(-units / 2, -height / 2);

  // paper with a thick, light edge
  ctx.save();
  ctx.shadowColor = 'rgba(60,60,140,.34)';
  ctx.shadowBlur = 70 * u;
  ctx.shadowOffsetY = 34 * u;
  const edge = ctx.createLinearGradient(0, 0, units, height);
  edge.addColorStop(0, '#ffffff');
  edge.addColorStop(1, '#c9d6fb');
  ctx.fillStyle = edge;
  ctx.beginPath(); ctx.roundRect(6, 7, units, height, 20); ctx.fill();
  ctx.restore();
  const face = ctx.createLinearGradient(0, 0, units * 0.6, height);
  face.addColorStop(0, '#ffffff');
  face.addColorStop(1, '#f2f4ff');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.roundRect(0, 0, units, height, 20); ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '-0.4px';
  const compact = units < 400;
  text(`${compact ? 'Bill' : 'Invoice'} #${SAMPLE_INVOICE.number}`, 26, 46, 21, 600, INK);
  const overs = ROWS.filter(r => r.status === 'over').length, badge = `${overs} overcharges`;
  ctx.font = `600 13px ${sans}`;
  const bw = ctx.measureText(badge).width + 46;
  ctx.fillStyle = '#fddedd';
  ctx.beginPath(); ctx.roundRect(units - 24 - bw, 29, bw, 34, 17); ctx.fill();
  icon(ctx, units - 24 - bw + 20, 46, 8, 'over');
  text(badge, units - 38, 46.5, 13, 600, DEEP_RED, sans, 'right');

  const y = (i: number) => HEADER + ROW * (i + 0.5);
  const band = (i: number, from: number, to: number) => {
    ctx.fillStyle = { over: '#fddcdc', match: '#d9f2e4', review: '#ffedc2' }[ROWS[i]!.status];
    ctx.beginPath(); ctx.roundRect(from, y(i) - 21, to - from, 42, 10); ctx.fill();
  };

  if (revealed) {
    const row = ROWS[active]!, tone = { over: DEEP_RED, match: GREEN, review: '#7a4d00' }[row.status];
    const cx = compact ? 84 : 12;
    band(active, cx - 140, units - 10);
    text(row.line.label, cx, y(active), compact ? 12.5 : 15, 600, tone, sans, 'center');
    text(row.detail[0], cx, y(active) + 33, compact ? 11 : 12, 600, INK, sans, 'center');
    text(row.detail[1], cx, y(active) + 49, compact ? 11 : 12, 400, SOFT, sans, 'center');
    ctx.restore();
    return;
  }

  ROWS.forEach((row, i) => {
    if (i === active) band(i, 8, units - 10);
    else if (i > 0 && i - 1 !== active) { ctx.fillStyle = '#e3e7f3'; ctx.fillRect(24, HEADER + ROW * i, units - 48, 1); }
    const on = i === active && row.status === 'over';
    text(row.line.label, 26, y(i), compact ? 13 : 14.5, on ? 600 : 400, on ? DEEP_RED : INK);
    const amountX = units - 58;
    text(formatMoney(row.line.billedTotal), amountX, y(i), compact ? 11.5 : 12.5, on ? 600 : 400, on ? RED : INK, print, 'right');
    icon(ctx, units - 34, y(i), 9, row.status);
  });
  ctx.restore();
}

export function paintHero(ctx: CanvasRenderingContext2D, scene: Scene, active: number, revealed: boolean) {
  paintLight(ctx, scene);
  const box = scene.rect('invoice');
  if (!box) return;
  const contract = scene.rect('contract'), checking = scene.rect('checking'), finding = scene.rect('finding');
  if (!revealed && contract) {
    const x = contract.x + contract.width - 6, y = contract.y + contract.height * 0.42;
    thread(ctx, [[x, y], [x + 46, y], [x + 62, y + 18], [box.x + box.width * 0.44, box.y + 14]], '140,180,255');
  }
  if (!revealed && checking) {
    const x = checking.x + checking.width * 0.45, y = checking.y + checking.height;
    thread(ctx, [[x, y], [x - 8, y + 44], [x - 60, y + 54], [box.x + box.width - 4, box.y + 62]], '140,190,255');
  }
  if (finding && !revealed) {
    const lens = lensPosition(box, active), x = lens.x - lens.radius * 0.35, y = lens.y + lens.radius * 0.93;
    const endY = Math.max(finding.y + finding.height * 0.42, y + 20);
    if (scene.width > 900) thread(ctx, [[x, y], [x - 46, y + 40], [finding.x - 62, endY - 14], [finding.x + 4, endY]], '255,140,120');
  }
  paintInvoice(ctx, box, active, revealed);
}
