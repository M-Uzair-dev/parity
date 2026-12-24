import {
  GAP,
  IOR,
  domeHeight,
  refractOffset,
  sdRoundBox,
  type Body,
} from "./optics";

export type DisplacementMap = { href: string; scale: number };

/** Turns the shared optics into a map an SVG filter can use to bend live page content. */
export function displacementMap(
  width: number,
  height: number,
  shape: Pick<Body, "bezel" | "height" | "profile">,
  radius = Math.min(width, height) / 2,
): DisplacementMap {
  const body = {
    x: width / 2,
    y: height / 2,
    halfWidth: width / 2,
    halfHeight: height / 2,
    radius,
    ...shape,
  };
  const top = (x: number, y: number) =>
    domeHeight(sdRoundBox(x, y, body), body);
  const offsets = new Float32Array(width * height * 2);
  let max = 1;

  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const x = column + 0.5,
        y = row + 0.5,
        distance = sdRoundBox(x, y, body);
      if (distance > 0 || distance < -shape.bezel - 1) continue; // outside, or on the flat middle
      const gx = (top(x + 0.75, y) - top(x - 0.75, y)) / 1.5;
      const gy = (top(x, y + 0.75) - top(x, y - 0.75)) / 1.5;
      const slope = Math.hypot(gx, gy);
      if (slope < 1e-4) continue;
      const shift = refractOffset(
        slope,
        top(x, y) + (GAP * shape.height) / 60,
        IOR.green,
      );
      const i = (row * width + column) * 2;
      offsets[i] = (gx / slope) * shift;
      offsets[i + 1] = (gy / slope) * shift;
      max = Math.max(max, shift);
    }

  const canvas = Object.assign(document.createElement("canvas"), {
    width,
    height,
  });
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    image.data[i * 4] = Math.round(127.5 + (offsets[i * 2]! / max) * 127.5);
    image.data[i * 4 + 1] = Math.round(
      127.5 + (offsets[i * 2 + 1]! / max) * 127.5,
    );
    image.data[i * 4 + 2] = 128;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return { href: canvas.toDataURL(), scale: 2 * max };
}
