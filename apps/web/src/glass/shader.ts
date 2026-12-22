import { GAP, IOR, MAX_BODIES } from './optics';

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
uniform vec2 uMix[N];    // reveal, merge
out vec4 color;

float roundBox(vec2 p, vec4 b, float r){ vec2 q = abs(p - b.xy) - b.zw + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }

struct Field { float d; vec3 shape; float reveal; };
Field field(vec2 p){
  Field f = Field(1e5, vec3(1.), 0.); float merge = 0.;
  for (int i = 0; i < uCount; i++) {
    float e = roundBox(p, uBox[i], uShape[i].x), k = min(merge, uMix[i].y), h;
    if (k > 0.) { h = clamp(.5 + .5 * (f.d - e) / k, 0., 1.); f.d = mix(f.d, e, h) - k * h * (1. - h); }
    else { h = step(e, f.d); f.d = min(f.d, e); }
    f.shape = mix(f.shape, uShape[i].yzw, h); f.reveal = mix(f.reveal, uMix[i].x, h); merge = mix(merge, uMix[i].y, h);
    if (i == 0) merge = uMix[0].y;
  }
  return f;
}
float dome(Field f){ float k = 1. - clamp(-f.d / f.shape.x, 0., 1.); return f.shape.y * sqrt(max(1. - pow(k, f.shape.z), 0.)); }
vec3 page(vec2 p, float reveal){ vec2 u = p / uSize; vec3 a = texture(uBase, u).rgb; return reveal > 0. ? mix(a, texture(uRevealed, u).rgb, reveal) : a; }
float studio(vec3 r){
  return 2.2 * smoothstep(.90, .985, dot(r, normalize(vec3(-.55, -.75, .42))))
       + 1.6 * smoothstep(.94, .99, dot(r, normalize(vec3(.62, .74, .25))));
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  Field f = field(p);
  if (f.d > 70.) { color = uOverlay ? vec4(0.) : vec4(page(p, 0.), 1.); return; }

  float shade = .17 * smoothstep(24., -30., field(p - vec2(7., 17.)).d);
  float caustic = .15 * smoothstep(-6., -34., field(p - vec2(12., 24.)).d);
  float inside = smoothstep(.6, -.6, f.d);
  vec3 outside = uOverlay ? vec3(0.) : page(p, 0.) * (1. - shade) + vec3(1., .97, .92) * caustic;
  if (inside <= 0.) { color = uOverlay ? vec4(0., 0., 0., shade * .9) : vec4(outside, 1.); return; }

  vec2 e = vec2(.75, 0.);
  vec2 slope = vec2(dome(field(p + e.xy)) - dome(field(p - e.xy)), dome(field(p + e.yx)) - dome(field(p - e.yx))) / 1.5;
  vec3 n = normalize(vec3(-slope, 1.));
  float fresnel = pow(1. - n.z, 5.);
  float light = studio(reflect(vec3(0., 0., -1.), n)) * (.02 + 1.3 * fresnel);
  float rim = smoothstep(2.2, .2, abs(f.d + 1.1));
  float lit = pow(abs(dot(normalize(n.xy + 1e-5), normalize(vec2(-.6, -.8)))), 2.5);
  float white = light + rim * lit * .75, dark = .85 * fresnel + rim * (1. - lit) * .16;

  if (uOverlay) {
    float w = clamp(white, 0., 1.), k = clamp(dark * .45, 0., 1.) * (1. - w);
    vec4 glass = vec4(vec3(w), w + k);
    color = mix(vec4(0., 0., 0., shade * .9), glass, inside);
    return;
  }
  vec3 through; vec3 ior = vec3(${IOR.red}, ${IOR.green}, ${IOR.blue}); float depth = dome(f) + ${GAP.toFixed(1)} * f.shape.y / 60.;
  for (int i = 0; i < 3; i++) {
    vec3 r = refract(vec3(0., 0., -1.), n, 1. / ior[i]);
    through[i] = page(p + r.xy / max(-r.z, .2) * depth, f.reveal)[i];
  }
  color = vec4(mix(outside, through * (1. - dark) + white, inside), 1.);
}`;
