# Design language

Parity asks people to trust its numbers, so the numbers sit on plain white paper. Glass and colour go around them.

## Glass

The glass bends what is behind it, like a real lens. It is not a blurred white box.

- The hero of the landing page, with its lens, is drawn with WebGL. The surface has a height, and light is refracted through it at each point.
- Everywhere else, Chromium browsers bend the live page through an SVG filter. Safari and Firefox can't do that, so they get the same edges and light without the bending.

Rules for using it:

- Glass is for things that float: the navigation bar, buttons, summary cards, trays.
- Tables, forms, contracts and emails are never glass.
- Text on glass gets a little white behind it. The navigation bar is also blurred, because page text runs under it. A test scrolls the whole page and checks that the labels keep a contrast of at least 4.5 to 1.
- On a pale page, glass gets bright edges. Dark edges made it look dirty.

## Colour

| Name | Value | Used for |
|---|---|---|
| Ink | `#17122b` | Text and main buttons. A very dark violet |
| Soft | `#5a5474` | Secondary text |
| Mist | `#f1f5f8` | Page background |
| Paper | `#ffffff` | Anything you read closely |
| Violet, sky, amber | `#c4bbfa` `#7fd0fb` `#ffc94a` | Light behind the glass |

Three colours carry meaning:

| Meaning | Value |
|---|---|
| Overcharged | `#cc2431` red |
| Correct, or money back | `#1b7f50` green |
| Needs your decision | `#8a5a00` amber |

They always come with a word, an icon or an amount, so nobody has to tell red from green.

## Type

Host Grotesk is used for everything you read, with tight spacing in large sizes. Martian Mono is used for amounts in tables and documents, so digits line up and look printed.

## Motion

Motion should show what changed.

- The hero plays once. The lens comes down, stops for about a second on each line of the bill, and each line is marked as it is checked. It explains the product without a word.
- In the dashboard, amounts count up when they change, lists arrive in order, and buttons give a little when pressed.
- Nothing makes you wait. A click takes over the hero at once. Only the progress bar loops, while a job is running. If the computer is too slow, it skips to the end.
- With "reduce motion" switched on, everything is simply there.

## Words

Short sentences and everyday words. The screen says "Match the labels on a bill", not "Configure mappings". An error says what happened and what to do: "This looks like a scan, so there is no text to read. Upload the original PDF instead."
