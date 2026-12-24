import { GAP, IOR, MAX_BODIES } from "./optics";

export const VERTEX = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

/**
 * Clear glass over a drawn backdrop. The glass adds no colour of its own: it only moves what is behind it,
 * splits it slightly by wavelength, and reflects two studio lights.
 * With uOverlay set it outputs just the light and shade, transparent everywhere else.
 */
export const FRAGMENT = `#version 300 es
precision highp float;
#define N ${MAX_BODIES}
uniform sampler2D uBase, uRevealed;
uniform vec2 uSize;
uniform float uDpr;
uniform int uCount;
uniform bool uOverlay;
uniform vec4 uBox[N];    // centre, half size
uniform vec4 uShape[N];  // radius, bezel, height, profile
uniform float uReveal[N];
uniform float uBlend;    // how softly shapes flow together, as a height squared
out vec4 color;

float roundBox(vec2 p, vec4 b, float r){ vec2 q = abs(p - b.xy) - b.zw + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }

/**
 * All shapes as one surface: x is the height of the glass squared, y the thickness and z the reveal of the shapes here.
 * Squared height is used because it is smooth everywhere, also in the middle of a drop, and passes through zero at the edge.
 * Each shape counts by how high it is, and that share changes gradually, so there is no line where one ends and the next begins.
 */
vec3 surface(vec2 p){
  float h2[N], top = -1e9;
  for (int i = 0; i < uCount; i++) {
    float k = max(1. + roundBox(p, uBox[i], uShape[i].x) / uShape[i].y, 0.);
    h2[i] = uShape[i].z * uShape[i].z * (1. - pow(k, uShape[i].w)); top = max(top, h2[i]);
  }
  float sum = 0.; vec2 mixed = vec2(0.);
  for (int i = 0; i < uCount; i++) { float w = exp((h2[i] - top) / uBlend); sum += w; mixed += w * vec2(uShape[i].z, uReveal[i]); }
  return vec3(top + uBlend * log(sum), mixed / sum);
}
/** Distance to the nearest edge, for the shadow. */
float gap(vec2 p){
  float near = 1e5, sum = 0.;
  for (int i = 0; i < uCount; i++) near = min(near, roundBox(p, uBox[i], uShape[i].x));
  for (int i = 0; i < uCount; i++) sum += exp((near - roundBox(p, uBox[i], uShape[i].x)) / 12.);
  return sum > 0. ? near - 12. * log(sum) : near;
}
vec3 page(vec2 p, float reveal){ vec2 u = p / uSize; vec3 a = texture(uBase, u).rgb; return reveal > 0. ? mix(a, texture(uRevealed, u).rgb, reveal) : a; }
float studio(vec3 r){
  return 2.2 * smoothstep(.90, .985, dot(r, normalize(vec3(-.55, -.75, .42))))
       + 1.6 * smoothstep(.94, .99, dot(r, normalize(vec3(.62, .74, .25))));
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  if (gap(p) > 70.) { color = uOverlay ? vec4(0.) : vec4(page(p, 0.), 1.); return; }

  float shade = .17 * smoothstep(24., -30., gap(p - vec2(7., 17.)));
  float caustic = .15 * smoothstep(-6., -34., gap(p - vec2(12., 24.)));
  vec3 f = surface(p); vec2 e = vec2(.75, 0.);
  vec2 rise = vec2(surface(p + e.xy).x - surface(p - e.xy).x, surface(p + e.yx).x - surface(p - e.yx).x) / 1.5;
  float steep = length(rise), d = -f.x / max(steep, 1e-3);
  float inside = smoothstep(.6, -.6, d);
  vec3 outside = uOverlay ? vec3(0.) : page(p, 0.) * (1. - shade) + vec3(1., .97, .92) * caustic;
  if (inside <= 0.) { color = uOverlay ? vec4(0., 0., 0., shade * .9) : vec4(outside, 1.); return; }

  float height = sqrt(max(f.x, 0.)); vec2 slope = rise / (2. * sqrt(max(f.x, 0.) + .4 * steep + 1e-3));
  vec3 n = normalize(vec3(-slope, 1.));
  float fresnel = pow(1. - n.z, 5.);
  float light = studio(reflect(vec3(0., 0., -1.), n)) * (.02 + 1.3 * fresnel);
  float rim = smoothstep(2.2, .2, abs(d + 1.1));
  float lit = pow(abs(dot(normalize(n.xy + 1e-5), normalize(vec2(-.6, -.8)))), 2.5);
  float white = light + rim * lit * .75, dark = .85 * fresnel + rim * (1. - lit) * .16;

  if (uOverlay) {
    float w = clamp(white, 0., 1.), k = clamp(dark * .45, 0., 1.) * (1. - w);
    vec4 glass = vec4(vec3(w), w + k);
    color = mix(vec4(0., 0., 0., shade * .9), glass, inside);
    return;
  }
  vec3 through; vec3 ior = vec3(${IOR.red}, ${IOR.green}, ${IOR.blue}); float depth = height + ${GAP.toFixed(1)} * f.y / 60.;
  for (int i = 0; i < 3; i++) {
    vec3 r = refract(vec3(0., 0., -1.), n, 1. / ior[i]);
    through[i] = page(p + r.xy / max(-r.z, .2) * depth, f.z)[i];
  }
  color = vec4(mix(outside, through * (1. - dark) + white, inside), 1.);
}`;
