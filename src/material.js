import * as THREE from 'three';
import { UNITS, LOWER_BOUNDS, S0 } from './geology.js';

const vertexShader = /* glsl */`
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vPos = position;
  vNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */`
varying vec3 vPos;
varying vec3 vNormal;

uniform float uAmp;
uniform float uWave;
uniform float uAxis;
uniform float uPlunge;
uniform float uTiltDip;
uniform float uTiltAz;
uniform float uS0;
uniform float uBounds[NUNITS];
uniform float uVis[NUNITS];
uniform vec3  uColors[NUNITS];
uniform float uClipOn;
uniform vec3  uClipN;
uniform float uClipD;

float foldF(vec2 p) {
  float ca = cos(uAxis), sa = sin(uAxis);
  float u = p.x * ca - p.y * sa;
  float v = p.x * sa + p.y * ca;
  float f = uAmp * cos(6.2831853 * u / uWave) - v * tan(uPlunge);
  f -= tan(uTiltDip) * (p.x * sin(uTiltAz) + p.y * cos(uTiltAz));
  return f;
}

void main() {
  #if IS_CAP == 0
  if (uClipOn > 0.5 && dot(uClipN, vPos) > uClipD) discard;
  #endif

  // stratigraphic height of this point
  float s = vPos.z - foldF(vPos.xy) + uS0;

  int idx = 0;
  for (int i = 1; i < NUNITS; i++) { if (s >= uBounds[i]) idx = i; }
  if (uVis[idx] < 0.5) discard;
  vec3 col = uColors[idx];

  // dark contact lines between units
  float d = 1000.0;
  for (int i = 1; i < NUNITS; i++) { d = min(d, abs(s - uBounds[i])); }
  float w = fwidth(s);
  float edge = 1.0 - smoothstep(0.5 * w, 1.5 * w + 1e-5, d);
  col = mix(col, vec3(0.02), 0.55 * edge);

  // simple lighting (normal flipped to face the camera)
  vec3 n = normalize(vNormal);
  float facing = dot(n, normalize(cameraPosition - vPos));
  if (facing < 0.0) n = -n;
  vec3 L = normalize(vec3(-0.4, -0.6, 0.7));
  float light = 0.4 + 0.6 * max(dot(n, L), 0.0);
  if (facing < 0.0) light *= 0.65;   // inside faces are darker

  gl_FragColor = vec4(col * light, 1.0);
  #include <colorspace_fragment>
}`;

export function createMaterials() {
  const uniforms = {
    uAmp: { value: 1.5 }, uWave: { value: 14 }, uAxis: { value: 0 }, uPlunge: { value: 0 },
    uTiltDip: { value: 0 }, uTiltAz: { value: 0 }, uS0: { value: S0 },
    uBounds: { value: LOWER_BOUNDS.slice() },
    uVis: { value: UNITS.map(() => 1) },
    uColors: { value: UNITS.map(u => new THREE.Color(u.color)) },
    uClipOn: { value: 0 },
    uClipN: { value: new THREE.Vector3(0, -1, 0) },
    uClipD: { value: 0 },
  };
  const make = isCap => new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    side: THREE.DoubleSide,
    defines: { NUNITS: UNITS.length, IS_CAP: isCap ? 1 : 0 },
  });
  return { uniforms, blockMat: make(false), capMat: make(true) };
}