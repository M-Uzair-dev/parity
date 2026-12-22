import { auditLines, formatMoney, priceFor, type BillLine, type Finding, type Rule } from '@parity/pricing';
import { SAMPLE_INVOICE, SAMPLE_LINES, SAMPLE_RULES } from '@/content/sample-bill';
import type { Rect, Scene } from '@/glass/GlassScene';

export const SAMPLE_AUDIT = auditLines(SAMPLE_LINES, SAMPLE_RULES);
export type Row = { line: BillLine; finding: Finding | undefined; status: 'over' | 'match' | 'review'; agreedText: string };

export const ROWS: Row[] = SAMPLE_LINES.map(line => {
  const finding = SAMPLE_AUDIT.findings.find(f => f.lineId === line.lineId);
  const rule = SAMPLE_RULES.find(r => r.charge === line.charge);
  const status = !finding ? 'match' : finding.difference === null ? 'review' : 'over';
  const agreed = finding ? finding.expectedAmount : rule ? priceFor(rule, line.billedQuantity) : null;
  return { line, finding, status, agreedText: agreed === null ? 'nothing agreed' : formatMoney(agreed) };
});

/** The hero shows the first few lines of the bill, enough to get the idea. */
export const LENS_ROWS = 4;
const INK = '#17122b', SOFT = '#5a5474', RED = '#cc2431', GREEN = '#1b7f50';
/** Top to bottom: the contract tucked behind the bill, the bill itself, and the email tucked under it. */
const TAB = 52, HEADER = 84, ROW = 62, FOOTER = 86;
const BILL = HEADER + ROW * LENS_ROWS + FOOTER;

/** What the contract says about a line, in a few words. */
function term(rule: Rule | undefined) {
  switch (rule?.type) {
    case 'per_unit': return `${formatMoney(rule.unitPrice)} per ${rule.unit}`;
    case 'first_plus_additional': return `${formatMoney(rule.firstPrice)}, then ${formatMoney(rule.additionalPrice)} per extra`;
    case 'flat': return `${formatMoney(rule.amount)} each`;
    default: return 'Nothing agreed';
  }
}

/** The bill is drawn on a grid of its own units, narrower on phones so the text stays readable. */
const grid = (box: Rect) => {
  const compact = box.width < 430, units = compact ? 340 : 580;
  return { compact, units, u: box.width / units, lensX: compact ? 276 : 488, lensR: compact ? 72 : 100 };
};

export function lensPosition(box: Rect, row: number) {
  const { u, lensX, lensR } = grid(box);
  return { x: box.x + lensX * u, y: box.y + (TAB + HEADER + ROW * (row + 0.5)) * u, radius: lensR * u };
}

const family = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'sans-serif';

/** One calm field of light, with a single soft horizon for the navigation bar to bend. */
export function paintLight(ctx: CanvasRenderingContext2D, { width: W, height: H }: Pick<Scene, 'width' | 'height'>) {
  const wide = W > 900, R = Math.max(W, H);
  ctx.fillStyle = '#f1f5f8';
  ctx.fillRect(0, 0, W, H);
  const glow = (x: number, y: number, r: number, rgb: string, alpha: number) => {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * R);
    for (const [stop, share] of [[0, 1], [0.4, 0.62], [0.75, 0.14], [1, 0]] as const) g.addColorStop(stop, `rgba(${rgb},${alpha * share})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  glow(wide ? 0.66 : 0.1, wide ? 0.2 : 0.62, 0.42, '188,176,252', 0.95);
  glow(wide ? 0.98 : 1, wide ? 0.42 : 0.72, 0.42, '134,206,253', 0.95);
  glow(wide ? 0.7 : 0.4, 0.98, 0.3, '255,198,156', 0.85);
  const hill = ctx.createLinearGradient(0, 0, W, 0);
  hill.addColorStop(0, '#f1f5f8');
  hill.addColorStop(0.5, '#e6e4fb');
  hill.addColorStop(1, '#cfe4fb');
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - 46);
  ctx.bezierCurveTo(W * 0.3, H - 30, W * 0.55, H - 74, W, H - 110);
  ctx.lineTo(W, H);
  ctx.fill();
  const fade = ctx.createLinearGradient(0, H - 26, 0, H);
  fade.addColorStop(0, 'rgba(241,245,248,0)');
  fade.addColorStop(1, '#f1f5f8');
  ctx.fillStyle = fade;
  ctx.fillRect(0, H - 26, W, 26);
}

/** The bill as it was sent. With `revealed`, the space under the lens shows what was agreed. */
export function paintHero(ctx: CanvasRenderingContext2D, scene: Scene, active: number, revealed: boolean) {
  paintLight(ctx, scene);
  const box = scene.rect('invoice');
  if (!box) return;
  const { compact, units, u, lensX } = grid(box);
  const sans = family('--font-grotesk');
  const text = (value: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left') => {
    ctx.font = `${weight} ${size}px ${sans}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };
  const pad = compact ? 22 : 36, amountX = compact ? 196 : 366;
  const y = (i: number) => HEADER + ROW * (i + 0.5);

  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.scale(u, u);
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '-0.3px';

  const row = ROWS[active]!, over = row.status === 'over';
  const rule = SAMPLE_RULES.find(r => r.charge === row.line.charge);
  const inset = compact ? 12 : 24, tabPad = inset + (compact ? 16 : 22), tabText = compact ? 12.5 : 15.5;
  /** A sheet that shows only its edge from behind the bill. */
  const sheet = (top: number, icon: string, label: string, value: string, middle: number) => {
    ctx.save();
    ctx.shadowColor = 'rgba(70,64,150,.16)';
    ctx.shadowBlur = 30 * u;
    ctx.shadowOffsetY = 10 * u;
    ctx.fillStyle = '#f8f7ff';
    ctx.beginPath(); ctx.roundRect(inset, top, units - inset * 2, TAB + 40, compact ? 18 : 22); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(tabPad, middle - 9);
    ctx.strokeStyle = SOFT;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke(new Path2D(icon));
    ctx.restore();
    text(label, tabPad + 27, middle, tabText, 400, SOFT);
    text(value, units - tabPad, middle, tabText, 600, INK, 'right');
  };
  sheet(0, 'M3 1h8l4 4v12H3ZM11 1v4h4M6 9h6M6 13h6', `Contract, page ${rule?.page}`, term(rule), TAB / 2 + 1);
  sheet(TAB + BILL - 40, 'M1 3h16v12H1ZM1 4l8 6 8-6', compact ? 'Dispute email' : 'Dispute email written', compact ? 'Ready to send' : 'Ready for you to send', TAB + BILL + TAB / 2 - 1);

  ctx.translate(0, TAB);
  ctx.save();
  ctx.shadowColor = 'rgba(70,64,150,.30)';
  ctx.shadowBlur = 80 * u;
  ctx.shadowOffsetY = 36 * u;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.roundRect(0, 0, units, BILL, compact ? 22 : 28); ctx.fill();
  ctx.restore();

  ctx.fillStyle = over ? '#fde3e3' : '#def3e7';
  ctx.beginPath(); ctx.roundRect(compact ? 8 : 14, y(active) - (compact ? 21 : 27), units - (compact ? 16 : 28), compact ? 42 : 54, 14); ctx.fill();

  if (revealed) {
    text('Agreed', lensX, y(active) - (compact ? 29 : 38), compact ? 12 : 15, 400, SOFT, 'center');
    text(row.agreedText, lensX, y(active) + 1, compact ? 19 : 29, 600, GREEN, 'center');
    text(over ? `${formatMoney(row.finding!.difference!)} extra` : 'Correct', lensX, y(active) + (compact ? 30 : 38), compact ? 11 : 14, 600, over ? RED : GREEN, 'center');
    ctx.restore();
    return;
  }

  const mark = (x: number, at: number, wrong: boolean) => {
    ctx.fillStyle = wrong ? RED : GREEN;
    ctx.beginPath(); ctx.arc(x, at, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(wrong ? `M${x} ${at - 4.5}v5M${x} ${at + 4.4}v.1` : `M${x - 4} ${at + 0.3}l2.8 2.8 5.2-5.8`));
  };
  text(`Invoice ${SAMPLE_INVOICE.number}`, pad, 44, compact ? 18 : 23, 600, INK);
  text('Billed', amountX, 45, compact ? 13 : 15, 400, SOFT, 'right');
  ROWS.slice(0, LENS_ROWS).forEach((r, i) => {
    const on = i === active && over;
    if (!compact) mark(pad + 10, y(i), r.status === 'over');
    text(compact ? r.line.label.split(',')[0]! : r.line.label, compact ? pad : pad + 31, y(i), compact ? 14 : 17.5, on ? 600 : 400, INK);
    text(formatMoney(r.line.billedTotal), amountX, y(i), compact ? 14 : 17.5, on ? 600 : 400, on ? RED : INK, 'right');
  });
  const foot = BILL - FOOTER;
  ctx.fillStyle = '#e4e8f1';
  ctx.fillRect(pad, foot + 8, units - pad * 2, 1);
  text(compact ? 'Overcharged' : 'Overcharged in total', pad, foot + 47, compact ? 14 : 17.5, 400, INK);
  text(formatMoney(SAMPLE_AUDIT.overcharged), amountX, foot + 47, compact ? 19 : 27, 600, INK, 'right');
  ctx.restore();
}
