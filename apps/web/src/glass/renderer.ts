import { MAX_BODIES, type Body } from "./optics";
import { FRAGMENT, VERTEX } from "./shader";

export function compileProgram(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(
      gl
        .getAttachedShaders(program)!
        .map((s) => gl.getShaderInfoLog(s))
        .join("\n") || "Glass shader did not link",
    );
  }
  return program;
}

export function uploadTexture(
  gl: WebGL2RenderingContext,
  texture: WebGLTexture,
  unit: number,
  source: TexImageSource,
) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** How gradually shapes join, as a share of the thickest one. Higher is softer. */
const BLEND = 0.25;
const UNIFORMS = [
  "uBase",
  "uRevealed",
  "uSize",
  "uDpr",
  "uCount",
  "uOverlay",
  "uBox",
  "uShape",
  "uReveal",
  "uBlend",
] as const;

/** Draws clear glass over a backdrop, or only its light and shade when `overlay` is set. No React in here. */
export class GlassRenderer {
  readonly gl: WebGL2RenderingContext;
  private program!: WebGLProgram;
  private at!: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  private textures!: [WebGLTexture, WebGLTexture];
  private bodies: Body[] = [];
  private size = { width: 1, height: 1, dpr: 1 };

  private constructor(
    gl: WebGL2RenderingContext,
    private overlay: boolean,
  ) {
    this.gl = gl;
    this.setup();
  }

  /** Returns null where WebGL2 is missing, so callers can show their fallback. */
  static create(
    canvas: HTMLCanvasElement,
    { overlay = false } = {},
  ): GlassRenderer | null {
    const gl = canvas.getContext("webgl2", {
      alpha: overlay,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: overlay,
    });
    return gl && !gl.isContextLost() ? new GlassRenderer(gl, overlay) : null;
  }

  /** Builds GPU objects. Call again after a lost context comes back. */
  setup() {
    const { gl } = this;
    this.program = compileProgram(gl, VERTEX, FRAGMENT);
    this.at = Object.fromEntries(
      UNIFORMS.map((n) => [n, gl.getUniformLocation(this.program, n)]),
    ) as typeof this.at;
    this.textures = [gl.createTexture(), gl.createTexture()];
  }

  resize(width: number, height: number, dpr: number) {
    const { canvas } = this.gl;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    this.size = { width: canvas.width / dpr, height: canvas.height / dpr, dpr };
  }

  setBase(source: TexImageSource) {
    uploadTexture(this.gl, this.textures[0], 0, source);
  }
  setRevealed(source: TexImageSource) {
    uploadTexture(this.gl, this.textures[1], 1, source);
  }

  setBodies(bodies: Body[]) {
    if (bodies.length > MAX_BODIES)
      throw new Error(`A glass scene holds at most ${MAX_BODIES} shapes`);
    this.bodies = bodies;
  }

  render() {
    const { gl, at, bodies, size } = this;
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.useProgram(this.program);
    gl.uniform1i(at.uBase, 0);
    gl.uniform1i(at.uRevealed, 1);
    gl.uniform2f(at.uSize, size.width, size.height);
    gl.uniform1f(at.uDpr, size.dpr);
    gl.uniform1i(at.uOverlay, this.overlay ? 1 : 0);
    gl.uniform1i(at.uCount, bodies.length);
    if (bodies.length) {
      gl.uniform4fv(
        at.uBox,
        bodies.flatMap((b) => [b.x, b.y, b.halfWidth, b.halfHeight]),
      );
      gl.uniform4fv(
        at.uShape,
        bodies.flatMap((b) => [b.radius, b.bezel, b.height, b.profile]),
      );
      gl.uniform1fv(
        at.uReveal,
        bodies.map((b) => b.reveal),
      );
      gl.uniform1f(
        at.uBlend,
        BLEND * Math.max(...bodies.map((b) => b.height)) ** 2,
      );
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.gl.deleteProgram(this.program);
    this.textures.forEach((t) => this.gl.deleteTexture(t));
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
