# Parity Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A premium, responsive landing page whose centrepiece is a clear water droplet that moves over a warehouse bill and shows what each line should have cost.

**Architecture:** A pnpm workspace with the Next.js app in `apps/web` and exact-money pricing code in `packages/pricing`, which the product's calculator will later extend. Glass has one optical model and two renderers: a WebGL2 scene per section that draws both the backdrop and the glass (all browsers), and an SVG displacement filter for glass over live page content (Chromium only, enhancement).

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, raw WebGL2, GSAP 3 with ScrollTrigger and `@gsap/react`, Vitest, Playwright. No Three.js and no smooth-scroll library.

**Spec:** There is no separate spec, by the owner's choice. Product decisions are in `docs/superpowers/plans/2026-12-22-parity-roadmap.md`. The visual reference is `docs/prototypes/liquid-glass.html` (open it in Chrome) plus `reference1.png`, `reference2.png` and `reference3.png` in the project root.

## Global Constraints

- Product name: `Parity`.
- Glass has **no tint, no fill, no opacity and no blur**. `blur(`, `backdrop-blur` and translucent white fills are banned on glass. Only refraction, dispersion, reflected light, a rim and a cast shadow are allowed.
- Never stack glass on glass. Never let running text pass behind a glass label.
- Colours: ink `#17122B`, mist `#F1F5F8`, paper `#FFFFFF`, vermilion `#F04E23`, violet `#C4BBFA`, sky `#7FD0FB`, amber `#FFC94A`. Vermilion means "overcharged" and nothing else. Amber means "needs review".
- Type: Host Grotesk for everything; Martian Mono only on the printed bill and contract. Both through `next/font/google`.
- Sentence case everywhere. No eyebrow labels, no all-caps, no arrows appended to buttons, no single highlighted word in a headline.
- No invented customers, logos, ratings, savings or accuracy figures. Sample data is labelled as sample data.
- Parity never sends email. Copy must say the user sends it.
- AI reads and writes; code does the maths. Copy must never imply that AI calculates amounts.
- A fee with no matching rule is "No contract basis", never a confirmed overcharge and never shown as $0.00.
- Money is a whole number of 1/10,000 dollar. `$3.30` is `33000`. No floats in any calculation.
- WCAG 2.2 AA contrast, visible keyboard focus, full keyboard use, `prefers-reduced-motion` respected.

## Review Focus

1. **WebGL missing or its context lost:** the hero still shows the headline, the bill and the button as normal page content. (Task 5)
2. **Touch users:** dragging over the bill must still scroll the page; the droplet must not trap the gesture. (Task 5)
3. **Safari and Firefox:** the navigation stays readable and clear without the SVG filter. (Task 6)
4. **Bad amounts in the sample checker**, such as an empty field, `abc`, `-5` or `1,234.50`: show a field message or accept it, never `NaN`. (Tasks 2 and 9)
5. **Browser zoom, resize and late fonts:** glass stays aligned with its label at 200% zoom and 320 px width. (Task 4)

## Design direction

**The one bold idea:** the glass does a job. The droplet is the audit. Outside it you see what was billed; inside it you see what the contract says. Everything else on the page stays quiet.

**From the references:** an airy page around one central object with text on both sides (1); strong colour behind glass and an uneven grid of product scenes (2); cool pale surfaces with violet, sky and amber, large tight headings and small tick-mark charts (3).

**Hero layout, desktop.** Text is left-aligned; the bill is centred and runs off the bottom edge.

```
 Parity        How it works  Sample bill  Questions     [Try a sample bill]

                      +------------------------+
 Your warehouse       | Northdock Fulfilment   |
 bill, checked        | Pick and pack     3.55 |
 line by line.        | Return handling  (----------)
                      | Pallet storage  ( 684.00    )    $74.50
 Parity compares      | Pick and pack   ( 4.10      )    overcharged on
 every charge...      | Carton, medium   (----------) o  this page
                      | Account review   45.00 |
 [Try a sample bill]  | ...                    |         1 fee with no
                      |                        |         contract basis
```

**Type scale (px, desktop / mobile):** display 84/46, heading 56/36, title 28/24, lead 21/19, body 17/17, small 14/14. Weight 500 for display and headings with -0.035em tracking, 400 for body. Amounts use `font-variant-numeric: tabular-nums`.

**Radii follow the object:** paper 2px, product panels 20px, controls full pill. No shared card style.

**Motion:** one page-load moment (the droplet falls from the logo and lands on the bill, 1.4s) and one scroll-linked sequence (Task 8). Everything else moves only in answer to the user.

## File structure

```
apps/web/src/
  app/layout.tsx, page.tsx, globals.css     fonts, tokens, page order
  app/lab/page.tsx                          glass test bench, 404 in production
  glass/optics.ts                           pure optics, shared by both renderers
  glass/shader.ts                           GLSL source
  glass/renderer.ts                         WebGL2 renderer, no React
  glass/displacement-map.ts                 SVG filter map
  glass/GlassScene.tsx, GlassBody.tsx       section canvas and its glass shapes
  glass/DomGlass.tsx                        glass over live page content
  sections/<Name>/                          one folder per section, with its backdrop painter
  content/sample-bill.ts                    the one source of sample data
packages/pricing/src/money.ts, rules.ts, audit.ts
```

---

### Task 1: Workspace, tokens and type

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `apps/web/` (Next.js, TypeScript, Tailwind, App Router, `src/`), `apps/web/src/app/{layout.tsx,page.tsx,globals.css}`, `apps/web/playwright.config.ts`
- Test: `apps/web/e2e/base.spec.ts`

**Interfaces:**
- Produces: CSS variables `--ink --mist --paper --over --violet --sky --amber`, matching Tailwind colour names, font variables `--font-grotesk` and `--font-print`. Root scripts `dev`, `build`, `test`, `e2e`, `typecheck`.

- [ ] **Step 1:** Run `git init`. Confirm `git check-ignore .env` prints `.env` before the first commit; that file holds a real key.
- [ ] **Step 2:** Scaffold the workspace and app. Playwright projects: `chromium`, `webkit`, `firefox`, and `mobile` (iPhone 15, WebKit), with `fullyParallel: true`.
- [ ] **Step 3: Write the failing test**

```ts
test('page has the brand basics', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Parity: warehouse bills checked line by line');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(241, 245, 248)');
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(23, 18, 43)');
});
```

- [ ] **Step 4:** Run `pnpm e2e base`. Expected: FAIL on the title.
- [ ] **Step 5:** Add tokens, fonts, metadata and an `h1` reading "Your warehouse bill, checked line by line."
- [ ] **Step 6:** Run `pnpm e2e base && pnpm typecheck && pnpm build`. Expected: all pass.
- [ ] **Step 7:** Commit `chore: set up workspace and design tokens`.

### Task 2: Exact pricing package

**Files:**
- Create: `packages/pricing/src/{money.ts,rules.ts,audit.ts,index.ts}`, `apps/web/src/content/sample-bill.ts`
- Test: `packages/pricing/test/{money,rules,audit}.test.ts`, `apps/web/src/content/sample-bill.test.ts`

**Interfaces:**
- Produces:

```ts
type Money = number;                                  // whole number, 1/10,000 dollar
parseMoney(text: string): Money | null;               // null when invalid
formatMoney(m: Money): string;                        // "$3.30"
roundToCents(m: Money): Money;                        // half up
type Rule = { id: string; charge: string; sourceQuote: string; page: number } & (
  | { type: 'flat'; amount: Money }
  | { type: 'per_unit'; unitPrice: Money }
  | { type: 'first_plus_additional'; firstPrice: Money; additionalPrice: Money });
priceFor(rule: Rule, quantity: number): Money;
type BillLine = { lineId: string; label: string; charge: string; orderId?: string; billedQuantity: number; actualQuantity: number | null; billedTotal: Money };
type Reason = 'wrong_price' | 'wrong_quantity' | 'duplicate' | 'no_contract_basis' | 'cannot_check';
type Finding = { lineId: string; ruleId: string | null; reason: Reason; expectedAmount: Money | null; billedAmount: Money; difference: Money | null; calculation: string };
auditLines(lines: BillLine[], rules: Rule[]): { findings: Finding[]; overcharged: Money; needsReview: number };
```

`sample-bill.ts` exports `SAMPLE_LINES: BillLine[]` and `SAMPLE_RULES: Rule[]`.

- [ ] **Step 1: Write the failing tests**

```ts
test.each([['3.30', 33000], ['$1,234.50', 12345000], ['0.125', 1250], ['0', 0]])('parses %s', (t, m) => expect(parseMoney(t)).toBe(m));
test.each(['', 'abc', '-5', '1.23456', '1,23', 'NaN'])('rejects %s', t => expect(parseMoney(t)).toBeNull());
test('first plus additional', () => {
  const r = { id: 'r1', charge: 'pick_pack', type: 'first_plus_additional', firstPrice: 25000, additionalPrice: 4000, sourceQuote: 'q', page: 4 } as const;
  expect(priceFor(r, 3)).toBe(33000); expect(priceFor(r, 1)).toBe(25000); expect(priceFor(r, 0)).toBe(0);
});
test('a fee with no rule is for review, not an overcharge', () => {
  const r = auditLines([{ lineId: 'a', label: 'Account review fee', charge: 'account_review', billedQuantity: 1, actualQuantity: 1, billedTotal: 450000 }], []);
  expect(r).toMatchObject({ overcharged: 0, needsReview: 1, findings: [{ reason: 'no_contract_basis', expectedAmount: null, difference: null }] });
});
test('sample bill totals', () => {
  const r = auditLines(SAMPLE_LINES, SAMPLE_RULES);
  expect(formatMoney(r.overcharged)).toBe('$74.50'); expect(r.needsReview).toBe(1);
});
```

Also assert: a repeated `orderId` and `charge` gives one `duplicate` with `expectedAmount: 0`; `actualQuantity: null` gives `cannot_check` with `difference: null`; an undercharge has a negative `difference` and does not reduce `overcharged`.

- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL, modules not found.
- [ ] **Step 3:** Implement. Parse from the text's digits, never `parseFloat`. If quantity and price are both wrong, the reason is `wrong_quantity` and the calculation text shows both. Use the 15 lines in the prototype's `LINES` as sample data, with storage billed for 42 pallets against an actual 38 at $18.00, returns at $5.00 and cartons at their billed prices. Give each order-based line its own `orderId`.
- [ ] **Step 4:** Run `pnpm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add exact pricing package and sample bill`.

### Task 3: Glass renderer

**Files:**
- Create: `apps/web/src/glass/{optics.ts,shader.ts,renderer.ts}`, `apps/web/src/app/lab/page.tsx`
- Test: `apps/web/src/glass/optics.test.ts`, `apps/web/e2e/glass.spec.ts`

**Interfaces:**
- Produces:

```ts
type Body = { x: number; y: number; halfWidth: number; halfHeight: number; radius: number; bezel: number; height: number; reveal: 0 | 1; merge: number }; // CSS px, scene coordinates
const MAX_BODIES = 12;
const PRESETS: Record<'droplet' | 'bead' | 'control' | 'panel', Pick<Body, 'bezel' | 'height' | 'reveal' | 'merge'>>;
sdRoundBox(px, py, body): number;  domeHeight(distance, body): number;  refractOffset(slope, depth, ior): number;
class GlassRenderer { constructor(canvas: HTMLCanvasElement);
  setBackdrops(base: HTMLCanvasElement, revealed?: HTMLCanvasElement): void; setBodies(b: Body[]): void;
  render(): void; resize(w: number, h: number, dpr: number): void; dispose(): void; onLost?: () => void; onRestored?: () => void; }
```

Start from the shader in `docs/prototypes/liquid-glass.html`. Keep its optics: rounded-box distance, smooth-minimum merging, squircle profile (exponent 3.5) for controls and spherical profile (2.0) for droplets, Snell refraction per colour channel at 1.405, 1.425 and 1.450, a two-light studio reflection, a lit rim, a cast shadow and a caustic. Preset values: droplet bezel 130, height 82; bead 25, 20; control 26, 22; panel 30, 26. Optical gap 46.

Change these things:
- Base reflectance is `0`, not `0.02`, so the flat middle of a pane passes light through unchanged.
- Bodies merge only when both have `merge > 0`, so a droplet never fuses with a button.
- Skip per-pixel work for bodies whose bounds plus 60px do not contain the pixel.

- [ ] **Step 1: Write the failing tests.** `/lab?case=<name>` renders one 400x300 scene and sets `data-ready`. These tests are the owner's "no tint, no opacity, no blur" rule in measurable form.

```ts
for (const [name, rgb] of [['mist', [241,245,248]], ['ink', [23,18,43]], ['sky', [127,208,251]]] as const)
  test(`clear over ${name}: no tint`, async ({ page }) => {
    const px = await centrePixel(page, `flat-${name}`);
    px.forEach((v, i) => expect(Math.abs(v - rgb[i])).toBeLessThanOrEqual(1));
  });
test('no blur: 2px stripes keep their contrast through a pane', async ({ page }) =>
  expect(await contrastThroughCentre(page, 'stripes')).toBeGreaterThan(0.95));
test('the edge refracts', async ({ page }) =>
  expect(await differenceAtBezel(page, 'grid')).toBeGreaterThan(0.15));
test('droplet magnifies 1.2x to 1.5x at its centre', async ({ page }) => {
  const m = await centreMagnification(page, 'ruler'); expect(m).toBeGreaterThan(1.2); expect(m).toBeLessThan(1.5); });
```

Write those four helpers in `e2e/glass-pixels.ts` using `gl.readPixels` straight after `render()`. Unit-test `optics.ts`: zero slope gives zero offset; offset grows with slope; blue bends more than red; distance is 0 on the edge and negative inside.

- [ ] **Step 2:** Run `pnpm test optics` and `pnpm e2e glass`. Expected: FAIL.
- [ ] **Step 3:** Implement. Handle `webglcontextlost` (call `preventDefault`) and rebuild on restore.
- [ ] **Step 4:** Run both again. Expected: PASS in every project that has WebGL2. If Playwright's WebKit on Windows has none, skip only the pixel tests there, report the skip, and check a real iPhone or Mac before publishing.
- [ ] **Step 5:** Commit `feat: add clear liquid glass renderer`.

### Task 4: React glass components

**Files:**
- Create: `apps/web/src/glass/{GlassScene.tsx,GlassBody.tsx,DomGlass.tsx,displacement-map.ts}`
- Test: `apps/web/e2e/glass-layout.spec.ts`

**Interfaces:**
- Consumes: Task 3's `GlassRenderer`, `Body`, `PRESETS`.
- Produces:

```tsx
type Painter = (ctx: CanvasRenderingContext2D, size: { width: number; height: number }, revealed: boolean) => void;
<GlassScene paint={Painter} hasReveal? fallback={ReactNode} className?>
<GlassBody preset="control" as="button" | "a" | "div" ...>label</GlassBody>   // must be inside a GlassScene
<DomGlass className?>                                                          // over live page content
useGlassScene(): { setFreeBody(id: string, body: Body | null): void; invalidate(): void; ready: boolean }
```

The canvas is positioned inside its section, so it scrolls with the page and never lags behind its labels. Render only when something changes, and stop when off screen (`IntersectionObserver`). Cap DPR at 2; if the median of 20 frames exceeds 8 ms, drop to 1.5, then 1.

- [ ] **Step 1: Write the failing tests:** each glass shape is within 1px of its element's `getBoundingClientRect` at 1440px, at 320px, at 200% zoom and after a font swap; `GlassBody as="button"` is focusable, fires on Enter and shows a 2px ink focus ring with a 3px offset; an off-screen scene renders 0 frames in 500 ms; `fallback` appears when `getContext('webgl2')` returns null; no element inside `[data-glass]` has a computed `backdrop-filter` or `filter` containing `blur`.
- [ ] **Step 2:** Run `pnpm e2e glass-layout`. Expected: FAIL.
- [ ] **Step 3:** Implement. Await `document.fonts.ready` before the first paint and repaint on `ResizeObserver`. `DomGlass` uses the prototype's `domGlass` with height 14 and gap 16, only where `CSS.supports('backdrop-filter', 'url(#a)')` and the engine is Chromium. Elsewhere it draws just the rim and shadow. Press feedback: the shape widens 4% and flattens 6%, then springs back.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add React glass components`.

### Task 5: Hero

**Files:**
- Create: `apps/web/src/sections/Hero/{Hero.tsx,paint-bill.ts,useDroplet.ts}`
- Test: `apps/web/e2e/hero.spec.ts`

**Interfaces:**
- Consumes: `GlassScene`, `useGlassScene`, `SAMPLE_LINES`, `SAMPLE_RULES`, `auditLines`.
- Produces: `paintBill(ctx, box, lines, findings, revealed)`, reused in Task 8.

**Copy:** heading "Your warehouse bill, checked line by line." Lead "Parity compares every charge with your contract, shows the clause behind each overcharge and writes the dispute email." Button "Try a sample bill", linking to `#sample`. Readout "$74.50" / "overcharged on this page", then "1 fee with no contract basis". Caption "Sample bill".

- [ ] **Step 1: Write the failing tests:** the button scrolls to `#sample`; the readout starts at "$0.00" and reaches "$74.50" once the droplet has passed every line; the droplet handle is a focusable `role="slider"` labelled "Move the lens over the bill", Up and Down move it one line, and `aria-valuetext` reads, for example, "Pallet storage, billed $756.00, should be $684.00"; with reduced motion the droplet starts at rest on the storage line and the readout shows "$74.50" at once; a vertical touch swipe starting on the bill scrolls the page; with WebGL disabled the heading, bill and button are visible.
- [ ] **Step 2:** Run `pnpm e2e hero`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Draw the heading and readout into the backdrop as well as the DOM, so the droplet refracts them. Keep the DOM text for search and screen readers, and make it transparent only when `ready` is true.
  - Revealed amounts are vermilion. For the unlisted fee, the revealed text is "No basis" in ink on an amber bar.
  - Droplet spring: `v = (v + (target - x) * 0.09) * 0.76` at 60 Hz, using a fixed timestep so it feels the same at 120 Hz. Stretch along travel up to 16%.
  - On a mouse, it follows the pointer while over the bill and rests on the storage line otherwise. On touch, it glides down the lines once, then moves to wherever the user taps.
  - Layout below 768px: heading, button, then a full-width bill with a 110px droplet.
- [ ] **Step 4:** Run again, then capture 1440x900, 820x1180 and 390x844 screenshots and compare them with the prototype and `reference1.png`. Expected: tests pass; the bill is legible through the droplet's centre; nothing overlaps.
- [ ] **Step 5:** Commit `feat: add hero with audit droplet`.

### Task 6: Navigation

**Files:**
- Create: `apps/web/src/sections/Nav/Nav.tsx`, `apps/web/src/components/Logo.tsx`
- Test: `apps/web/e2e/nav.spec.ts`

**Interfaces:** Consumes `DomGlass`. Produces `<Logo />`: two equal horizontal bars meeting inside a droplet outline, an equals sign for parity, as inline SVG using `currentColor`.

Links: "How it works" `#how`, "Sample bill" `#sample`, "Questions" `#questions`. Button: "Try a sample bill". No "Sign in" until the app exists.

- [ ] **Step 1: Write the failing tests:** at 20 scroll positions down the page, no text element outside the nav has effective opacity above 0.05 within the label area; every link reaches its section with the heading visible below the bar; below 768px the links open from a "Menu" button, Escape closes it and focus returns to the button; labels have at least 4.5:1 contrast in WebKit and Firefox.
- [ ] **Step 2:** Run `pnpm e2e nav`. Expected: FAIL.
- [ ] **Step 3:** Implement a fixed 64px glass pill, 16px from the top. The page dissolves before reaching it: apply a `mask-image` gradient to the scrolling content, clear at 88px and solid at 132px from the top of the viewport. The mask belongs to the page, never to the glass.
- [ ] **Step 4:** Run again. Expected: PASS in all projects.
- [ ] **Step 5:** Commit `feat: add glass navigation`.

### Task 7: Four ways a bill goes wrong

**Files:** Create `apps/web/src/sections/Errors/{Errors.tsx,paint-errors.ts}`; test `apps/web/e2e/errors.spec.ts`

**Copy:** heading "Small mistakes, repeated thousands of times."

| Scene | Title | Text |
|---|---|---|
| Wide, violet | An old price | Returns were billed at $5.75. The contract says $5.00. |
| Tall, sky | A wrong quantity | 42 pallets were billed. The warehouse held 38. |
| Square, amber | A fee nobody agreed to | A $45.00 account review fee appears nowhere in the contract. |
| Wide, mist | The same charge twice | Order 10482 was billed for packing on two different lines. |

An uneven two-row grid (7+5, then 5+7 columns) sharing one `GlassScene`. Each scene is a drawing of its own mistake, not an icon: a price tag bent through a bead; 42 pallet blocks with 4 outlined in vermilion; a contract page with a gap where the fee should be; two identical lines joined by one merging droplet.

- [ ] **Step 1: Write the failing tests:** four `h3` headings in the order above; exactly 42 pallet marks of which 4 are flagged; one canvas in the section; single column with no horizontal scroll at 320px.
- [ ] **Step 2:** Run `pnpm e2e errors`. Expected: FAIL.
- [ ] **Step 3:** Implement. Hovering or focusing a scene moves its bead to the mistake; there are no entrance animations.
- [ ] **Step 4:** Run again and review screenshots. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add billing mistakes section`.

### Task 8: How it works

**Files:** Create `apps/web/src/sections/Evidence/{Evidence.tsx,paint-evidence.ts}`; test `apps/web/e2e/evidence.spec.ts`

**Interfaces:** Consumes `paintBill`, `GlassScene`, `priceFor`, `formatMoney`.

**Copy:** `id="how"`, heading "Every overcharge comes with its proof." One worked example runs through four numbered steps:
1. **Read the contract.** "Pick and pack is $2.50 for the first item and $0.40 for each additional item." Page 4.
2. **Confirm the rule.** First item $2.50. Each additional item $0.40. You approve it once.
3. **Recalculate the line.** 3 items: $2.50 + 2 x $0.40 = $3.30. This is done by code, not AI.
4. **Show the difference.** Billed $3.55, expected $3.30, overcharged $0.25.

- [ ] **Step 1: Write the failing tests:** the four steps are an `ol` in the DOM at all times; $3.30 and $0.25 are produced by `priceFor` and not typed as text; scrolling to 0%, 33%, 66% and 100% makes steps 1 to 4 `aria-current="step"`; with reduced motion or below 768px nothing is pinned and all steps are visible.
- [ ] **Step 2:** Run `pnpm e2e evidence`. Expected: FAIL.
- [ ] **Step 3:** Implement with `useGSAP` and one ScrollTrigger (`pin`, `scrub: 0.6`, 300% length). One droplet travels from the clause to the rule, the bill line and the result, and splits into two beads at step 4 for billed and expected. Load the `gsap-react` and `gsap-scrolltrigger` skills first.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add evidence walkthrough`.

### Task 9: Sample bill checker

**Files:** Create `apps/web/src/sections/Sample/{Sample.tsx,BillTable.tsx}`; test `apps/web/e2e/sample.spec.ts`

**Interfaces:** Consumes `auditLines`, `parseMoney`, `formatMoney`, `SAMPLE_LINES`, `SAMPLE_RULES`.

**Copy:** `id="sample"`, heading "Change a number and see what Parity finds." Lead "This is a sample bill. The check runs in your browser." Buttons "Check the bill" and "Reset". Results "Overcharged", "Needs review", and "This bill matches the contract." when nothing is found.

- [ ] **Step 1: Write the failing tests:** "Check the bill" shows `$74.50`; changing the first line from `3.55` to `3.30` gives `$74.25`; entering `abc`, `-5` or nothing shows "Enter an amount such as 3.30" on that field, keeps the last valid total and never prints `NaN`; `1,234.50` is accepted; opening a finding shows its clause, page and calculation; results are announced through `aria-live="polite"`; the table is usable at 320px.
- [ ] **Step 2:** Run `pnpm e2e sample`. Expected: FAIL.
- [ ] **Step 3:** Implement. The table sits on solid paper because it must be read and edited; glass is used only for its buttons. Results use the tick-mark bar from `reference3.png`, one tick per bill line, vermilion for overcharged and amber for review.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add interactive sample checker`.

### Task 10: Dispute email

**Files:** Create `apps/web/src/sections/Dispute/{Dispute.tsx,drafts.ts}`; test `apps/web/e2e/dispute.spec.ts`

**Copy:** heading "The email is written. You decide when it goes." Lead "Ask for changes, edit it yourself, then send it from your own inbox." Chips "Simpler", "Shorter", "Firmer", "Friendlier". Attachments "Evidence CSV", "Original bill", "Contract, page 4". Button "Copy email", which becomes "Copied". Caption "Prepared example".

- [ ] **Step 1: Write the failing tests:** each chip shows its own prepared draft; all five drafts contain "$74.50" and no other total; the email is editable, and choosing a chip after editing offers "Undo"; "Copy email" puts the visible text on the clipboard (Chromium), and if the clipboard is refused the text is selected and the message is "Press Ctrl+C to copy"; no text on the page says that Parity sends email.
- [ ] **Step 2:** Run `pnpm e2e dispute`. Expected: FAIL.
- [ ] **Step 3:** Implement with drafts written in `drafts.ts`. There is no AI call on the landing page.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add dispute email section`.

### Task 11: Questions, closing scene and metadata

**Files:** Create `apps/web/src/sections/Questions/Questions.tsx`, `apps/web/src/sections/Closing/{Closing.tsx,paint-closing.ts}`, `apps/web/src/app/{opengraph-image.tsx,icon.svg,sitemap.ts,robots.ts}`; test `apps/web/e2e/closing.spec.ts`

**Questions** (`id="questions"`, native `details`):
- **Does AI calculate the amounts?** No. AI reads the contract and drafts the emails. Ordinary code does every calculation.
- **What if a clause is unclear?** Parity asks you once, saves your answer and marks any finding that depends on it.
- **Does Parity email my warehouse?** No. It writes the email and tells you what to attach. You send it.
- **Which files do I need?** Your contract as a PDF with selectable text, the bill as a CSV and your order export as a CSV.

**Closing:** the word "Parity" at full page width, lying under a pool of clear water whose surface ripples from the pointer. Line "Know what you should have paid." Button "Try a sample bill". Footer "Parity is a portfolio project. All companies and bills shown are fictional."

- [ ] **Step 1: Write the failing tests:** every question opens by keyboard; the closing button goes to `#sample`; every link on the page resolves; the OG image returns 200 at 1200x630; ripples stop rendering within 4 seconds of the last pointer move.
- [ ] **Step 2:** Run `pnpm e2e closing`. Expected: FAIL.
- [ ] **Step 3:** Implement. The water is a 256x256 height field stepped with the two-buffer wave equation (damping 0.985), whose gradient feeds the same Snell offset as the glass.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add questions, closing scene and metadata`.

### Task 12: Quality pass

**Files:** Create `apps/web/e2e/{a11y,visual}.spec.ts`; modify whatever the pass finds.

- [ ] **Step 1:** Add an axe scan of the full page and of the open mobile menu. Expected: 0 violations.
- [ ] **Step 2:** Add screenshots of every section at 1440, 820 and 390px in Chromium and WebKit.
- [ ] **Step 3:** Run Lighthouse on a production build. Expected: performance at least 90 on desktop and 80 on mobile, accessibility 100, CLS below 0.02.
- [ ] **Step 4:** Measure the hero on this machine's Intel HD 620 at DPR 1. Expected: at most 5 ms a frame (the prototype took 2.6 ms).
- [ ] **Step 5:** Look at every screenshot beside the three references. For each section, write down one thing to remove and remove it.
- [ ] **Step 6:** Run `pnpm typecheck`, `pnpm test`, `pnpm e2e` and `pnpm build`. Expected: all pass.
- [ ] **Step 7:** Commit `chore: finish landing page quality pass`.
