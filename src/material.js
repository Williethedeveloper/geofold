import * as THREE from 'three';
import { UNITS, LOWER_BOUNDS, S0, BLOCK_DEPTH } from './geology.js';
import { landTexture, stoneTexture } from './land.js';

const vertexShader = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vPos=position;
  vNormal=normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const fragmentShader = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormal;
uniform float uAmp, uWave, uAxis, uPlunge, uTiltDip, uTiltAz, uS0, uLift, uDepth;
uniform float uBounds[NUNITS],uVis[NUNITS];
uniform vec3 uColors[NUNITS];
uniform float uClipOn, uClipD, uCover;
uniform vec3 uClipN;
uniform sampler2D uLand, uStone;

float foldF(vec2 p) {
  float ca=cos(uAxis), sa=sin(uAxis);
  float u=p.x*ca-p.y*sa, v=p.x*sa+p.y*ca;
  return uAmp*cos(6.2831853*u/uWave)-v*tan(uPlunge)+uLift
    -tan(uTiltDip)*(p.x*sin(uTiltAz)+p.y*cos(uTiltAz));
}

void main() {
  #if IS_CAP == 0
    if (uClipOn>.5 && dot(uClipN,vPos)>uClipD) discard;
  #endif
  float s=vPos.z-foldF(vPos.xy)+uS0;
  int idx=0;
  float dist=100.;
  for(int i=1;i<NUNITS;i++){
    if(s>=uBounds[i]) idx=i;
    dist=min(dist,abs(s-uBounds[i]));
  }
  if(uVis[idx]<.5) discard;
  #if IS_TOP == 1
    if(uCover>=.999){
      gl_FragColor=vec4(texture2D(uLand,vPos.xy/20.+.5,-.72).rgb,1.);
      return;
    }
  #endif
  vec3 n=normalize(vNormal);
  vec3 col=uColors[idx];
  float w=max(.001, fwidth(s));
  float shade=.87+dot(n,vec3(-.22,-.08,.12));
  #if IS_TOP == 1
    shade=.92+dot(n,vec3(-.29,-.22,.08));
  #endif
  #if IS_TOP == 1
    vec3 grain=texture2D(uStone,vPos.xy*.14).rgb-.5;
    vec3 grit=texture2D(uStone,vPos.xy*.053).rgb-.5;
  #else
  vec3 grain=texture2D(uStone,vec2(vPos.x+vPos.y*.9,s)*.16).rgb-.5;
  vec3 grit=texture2D(uStone,vec2(vPos.x-vPos.y,vPos.z)*.081).rgb-.5;
  #endif
  float bed=s-uBounds[idx];
  float micro=sin(38.*bed+grain.r*1.8)*.032+sin(15.*bed+grain.r)*.035;
  float bedding=1.-smoothstep(.014,.025+w,abs(bed-.14));
  bedding+=1.-smoothstep(.022,.044+w,abs(bed-.23));
  col*=1.+grain.r*.42+grit.g*.38+grit.b*.19+micro*(1.-smoothstep(.03,.16,w));
  col=mix(col,col*.61,bedding*.58);
  col*=1.-.53*(1.-smoothstep(0.,1.1*w+.011,dist));
  col+=.075*(1.-smoothstep(.0,.038+w,abs(bed-.064)));
  col*=shade*mix(.76,1.,smoothstep(-uDepth,0.,vPos.z));
  #if IS_TOP == 1
    col=mix(col,texture2D(uLand,vPos.xy/20.+.5,-.72).rgb,uCover);
  #endif
  gl_FragColor=vec4(col,1.);
}`;

function tex({ data, size }, repeat) {
  const map = new THREE.DataTexture(data, size, size);
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 1;
  map.needsUpdate = true;
  return map;
}

export function createMaterials() {
  const uniforms = {
    uAmp: { value: 1.5 },
    uWave: { value: 14 },
    uAxis: { value: 0 },
    uPlunge: { value: 0 },
    uTiltDip: { value: 0 },
    uTiltAz: { value: 0 },
    uS0: { value: S0 },
    uDepth: { value: BLOCK_DEPTH },
    uLift: { value: 0 },
    uCover: { value: 1 },
    uLand: { value: tex(landTexture(), false) },
    uStone: { value: tex(stoneTexture(), true) },
    uBounds: { value: LOWER_BOUNDS.slice() },
    uVis: { value: UNITS.map(() => 1) },
    uColors: { value: UNITS.map((u) => new THREE.Color(u.color).convertLinearToSRGB()) },
    uClipOn: { value: 0 },
    uClipN: { value: new THREE.Vector3(0, -1, 0) },
    uClipD: { value: 0 },
  };
  const make = (cap, top) =>
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      defines: { NUNITS: UNITS.length, IS_CAP: cap, IS_TOP: top },
    });
  return { uniforms, blockMat: make(0, 0), capMat: make(1, 0), topMat: make(0, 1) };
}
