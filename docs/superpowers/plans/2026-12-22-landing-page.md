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
- Colours: ink `#17122B`, mist `#F1F5F8`, paper `#FFFFFF`, red `#D92D3A`, green `#1B7F50`, violet `#C4BBFA`, sky `#7FD0FB`, amber `#FFC94A`. Red means "overcharged" and nothing else. Amber means "needs review".
- Type: Host Grotesk for everything; Martian Mono only on the printed bill and contract. Both through `next/font/google`.
- Sentence case everywhere. No eyebrow labels, no all-caps, no single highlighted word in a headline.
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

## Design direction (revised 22 December, from the owner's hero reference)

**The one bold idea:** the glass does a job. A clear lens rests on a tilted invoice. Outside it you see what was billed; inside it you see what was agreed.

**Glass is used in exactly four places:** the hero lens, the hero button, the navigation bar, and the water in the closing scene (with its button). Every other surface is solid. Floating cards are pearly solid panels, not glass.

**Hero:** heading on the left, tilted invoice centre right, small status cards around it joined by thin lines of light, total on the right, navigation pill fixed at the bottom centre. Broad violet, sky and peach light with crisp wave edges. The wave edges matter: they give the clear bar something to bend.

**Colours added:** red `#D92D3A` replaces vermilion and means "overcharged" only; green `#1B7F50` means "matches the contract".

**Logo:** the two-arch mark from the reference, traced as SVG.

**Sample bill, used everywhere:** invoice 20931, 8 lines.

| Line | Billed | Agreed | Result |
|---|---|---|---|
| Pick and pack, 3 items | 3.55 | 3.30 | +0.25 |
| Pallet storage, 42 | 756.00 | 630.00 (42 at $15.00) | +126.00 |
| Return handling | 5.75 | 5.75 | matches |
| Inbound receiving, 6 | 72.00 | 72.00 | matches |
| Pick and pack, 3 items | 3.55 | 3.30 | +0.25 |
| Pick and pack, 2 items | 2.90 | 2.90 | matches |
| Pick and pack, 2 items, same order | 2.90 | 0.00 | +2.90, duplicate |
| Account review fee | 45.00 | none | needs review |

Overcharged: `$129.40` on 4 lines. Needs review: 1.

**Type scale (px, desktop / mobile):** display 80/46, heading 56/36, title 26/22, lead 21/18, body 17/16, small 14/14. Weight 600 display, 500 headings, tracking -0.035em.

**Motion:** one page-load sequence in the hero, and the How it works panel changing with scroll. Everything else answers the user.

## File structure

```
apps/web/src/
  app/layout.tsx, page.tsx, globals.css     fonts, tokens, page order
  app/lab/page.tsx                          glass test bench
  glass/optics.ts, shader.ts, renderer.ts   optical model, GLSL, WebGL2 renderer
  glass/displacement-map.ts                 SVG filter map for live page content
  glass/GlassScene.tsx, DomGlass.tsx        React bindings
  glass/water.ts                            closing scene ripples
  sections/*.tsx                            one file per section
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
  await expect(page).toHaveTitle('Parity: your bills, checked against what you agreed');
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
  expect(formatMoney(r.overcharged)).toBe('$129.40'); expect(r.needsReview).toBe(1);
});
```

Also assert: a repeated `orderId` and `charge` gives one `duplicate` with `expectedAmount: 0`; `actualQuantity: null` gives `cannot_check` with `difference: null`; an undercharge has a negative `difference` and does not reduce `overcharged`.

- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL, modules not found.
- [ ] **Step 3:** Implement. Parse from the text's digits, never `parseFloat`. If quantity and price are both wrong, the reason is `wrong_quantity` and the calculation text shows both. Use the 8 sample lines in the Design direction section.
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

**Files:** `sections/Hero.tsx`, `sections/hero-paint.ts`, `components/Logo.tsx`; test `e2e/hero.spec.ts`

**Copy:** heading "Your bills, checked against what you agreed." Lead "Upload your warehouse contract and your bill. Parity finds the charges that don't belong." Button "Check a sample bill" to `#evidence`. Small "Two files to start: your contract and your bill." Right "Find the money your warehouse owes you."

- [ ] **Failing tests:** the button reaches `#evidence`; the total reads `$129.40` on "4 of 8 lines"; the lens is a `role="slider"` named "Move the lens over the bill", Up and Down move one row, and the storage row reads "Pallet storage, 42. Billed $756.00, agreed $630.00"; the finding card follows the lens (row 2 `+$126.00`, row 3 "Matches the contract"); with reduced motion the final state shows at once; with WebGL off the heading, button and a real bill table are visible; a touch swipe over the bill scrolls the page.
- [ ] Implement, pass, compare with the reference at 1440, 820 and 390px, commit `feat: add hero with audit lens`.

### Task 6: Navigation

**Files:** `sections/Nav.tsx`; test `e2e/nav.spec.ts`

Fixed glass pill, bottom centre: "How it works" `#how`, "Evidence" `#evidence`, "Accuracy" `#accuracy`, each with an icon. Text dissolves around the bar (a feathered elliptical mask on `[data-dissolve]` elements), while colour and panel edges keep passing behind it and visibly bend.

- [ ] **Failing tests:** in Chromium, a striped page behind the bar differs from the same page without the bar by more than 15% within 14px of its edge; the middle stays unblurred and untinted; links reach their headings; at 20 scroll positions every text element overlapping a label has a dissolving ancestor.
- [ ] Implement, pass, commit `feat: add glass navigation`.

### Task 7: Four ways a bill goes wrong

**Files:** `sections/Mistakes.tsx`; test `e2e/mistakes.spec.ts`

**Copy:** "Small mistakes, repeated thousands of times." Scenes: "An old price" (storage billed at $18.00 a pallet, the contract says $15.00), "A wrong quantity" (12 cartons billed, the order needed 9), "The same charge twice" (one order billed for packing on two lines), "A fee nobody agreed to" (a $45.00 account review fee appears nowhere in the contract). Uneven grid, each scene a drawing of its own mistake. No glass.

- [ ] **Failing tests:** four `h3` in order; 12 cartons of which 3 flagged; no horizontal scroll at 320px.
- [ ] Implement, pass, commit `feat: add billing mistakes section`.

### Task 8: How it works

**Files:** `sections/HowItWorks.tsx`; test `e2e/how.spec.ts`

`id="how"`, heading "From contract to credit in four steps." An `ol` of steps on the left; a sticky panel on the right shows the matching screen. Steps: "Upload the contract", "Approve the rules", "Check the bill", "Send the dispute".

- [ ] **Failing tests:** four list items always in the DOM; scrolling to each makes it `aria-current="step"` and shows its panel; below 900px each step shows its own panel inline.
- [ ] Implement, pass, commit `feat: add how it works`.

### Task 9: Evidence, with the live sample checker

**Files:** `sections/Evidence.tsx`; test `e2e/evidence.spec.ts`

`id="evidence"`, heading "Change a number. See the proof." Lead "This sample bill is checked in your browser as you type." An editable bill beside the proof for the selected line: clause, page, rule, calculation, result.

- [ ] **Failing tests:** starts at `$129.40`; storage changed to `630.00` gives `$3.40`; `abc`, `-5` and empty show "Enter an amount such as 3.30", keep the last valid total and never print `NaN`; `1,234.50` is accepted; selecting a line shows its clause and calculation; the total is `aria-live="polite"`; "Reset" restores everything; usable at 320px.
- [ ] Implement, pass, commit `feat: add live evidence checker`.

### Task 10: Dispute email

**Files:** `sections/Dispute.tsx`, `content/drafts.ts`; test `e2e/dispute.spec.ts`

Heading "The email is written. You decide when it goes." Lead "Ask for a change, edit it yourself, then send it from your own inbox." Chips "Simpler", "Shorter", "Firmer", "Friendlier". Button "Copy email". Caption "Prepared example".

- [ ] **Failing tests:** each chip shows its own draft; every draft contains `$129.40` and no other total; edits survive and "Undo" returns to them; "Copy email" copies the visible text; a refused clipboard selects the text and says "Press Ctrl+C to copy".
- [ ] Implement, pass, commit `feat: add dispute email section`.

### Task 11: Accuracy, questions, closing and metadata

**Files:** `sections/{Accuracy,Questions,Closing}.tsx`, `glass/water.ts`, `app/{opengraph-image.tsx,icon.svg}`; test `e2e/closing.spec.ts`

`id="accuracy"`, heading "AI reads. Code does the maths." Two columns: what AI does (reads the contract, suggests label matches, drafts emails) and what code does (checks each quote exists in the contract, calculates every amount, checks every amount in the email). Then "When Parity isn't sure, it says so." with the three honest results: "Unclear clause", "No contract basis", "Missing data". No accuracy figures until real ones exist.

Questions: as in the first version of this plan. Closing: "Parity" at full width under clear water that ripples from the pointer, line "Know what you should have paid.", footer "Parity is a portfolio project. All companies and bills shown are fictional."

- [ ] **Failing tests:** every question opens by keyboard; every on-page link resolves; OG image is 1200x630; ripples stop within 4 seconds; no percentage figure appears on the page.
- [ ] Implement, pass, commit `feat: add accuracy, questions and closing scene`.

### Task 12: Quality pass

**Files:** Create `apps/web/e2e/{a11y,visual}.spec.ts`; modify whatever the pass finds.

- [ ] **Step 1:** Add an axe scan of the full page and of the open mobile menu. Expected: 0 violations.
- [ ] **Step 2:** Add screenshots of every section at 1440, 820 and 390px in Chromium and WebKit.
- [ ] **Step 3:** Run Lighthouse on a production build. Expected: performance at least 90 on desktop and 80 on mobile, accessibility 100, CLS below 0.02.
- [ ] **Step 4:** Measure the hero on this machine's Intel HD 620 at DPR 1. Expected: at most 5 ms a frame (the prototype took 2.6 ms).
- [ ] **Step 5:** Look at every screenshot beside the three references. For each section, write down one thing to remove and remove it.
- [ ] **Step 6:** Run `pnpm typecheck`, `pnpm test`, `pnpm e2e` and `pnpm build`. Expected: all pass.
- [ ] **Step 7:** Commit `chore: finish landing page quality pass`.
