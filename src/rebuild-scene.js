import * as THREE from 'three';
import { depth, base, rocks } from './reconstruction.js';

// Interpolate signed height above the reference contact, rather than interpolating
// categorical colours. A vertex can belong to either side of a contact at the next edit.
function rockMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    extensions: { derivatives: true },
    uniforms: {
      gap: { value: 0 },
      fault: { value: -100 },
      clipped: { value: false },
      colors: { value: rocks.map(([, hex]) => new THREE.Color(hex).convertLinearToSRGB()) },
    },
    vertexShader: `
      attribute float distanceAbove;
      varying vec3 p, n;
      varying float h;
      void main(){
        p=position; n=normal; h=distanceAbove;
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 p, n;
      varying float h;
      uniform float gap, fault;
      uniform vec3 colors[3];
      uniform bool clipped;
      float line(float x, float width){
        float aa=max(0.0001, fwidth(x));
        return 1.-smoothstep(width,width+aa,abs(x));
      }
      void main(){
        vec3 normalWorld=normalize(n);
        vec3 color = h<0. ? colors[0] : h<gap ? colors[1] : colors[2];
        float light=.84+dot(normalWorld,vec3(-.27,-.15,.17));
        float bedding = (.042*sin(26.*h)+.027*sin(53.*h)) * (1.-smoothstep(.04,.14,fwidth(h)));
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        color *= light*(.95+grain*.075+bedding);
        color *= 1.-.46*max(line(h,.008),line(h-gap,.008));
        if(normalWorld.z>.1){
          if(clipped){
            float level=fract(4.*p.z+.5)-.5;
            color *= 1.-.12*line(level,.009);
          }else{
            float grid = max(line(fract(p.x+.5)-.5,.007),line(fract(p.y+.5)-.5,.007));
            color+=.095*grid;
          }
          color=mix(color,vec3(.98,.99,1.),.78*line(p.y,.012)*step(.37,fract(p.x*2.5)));
        }
        color=mix(color,vec3(.38,.09,.13),.94*line(p.x-fault-.25*p.y,.022));
        gl_FragColor=vec4(color,1.);
      }`,
  });
}

function panel(group, material, nx, ny) {
  const geom = new THREE.PlaneGeometry(1, 1, nx, ny);
  const position = geom.getAttribute('position');
  const height = new THREE.BufferAttribute(new Float32Array(position.count), 1);
  geom.setAttribute('distanceAbove', height);
  const mesh = new THREE.Mesh(geom, material);
  mesh.frustumCulled = false;
  group.add(mesh);
  return (field, east, get) => {
    let k = 0;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const [u, v, w] = get(i / nx, 1 - j / ny);
        const y = depth * (2 * v - 1);
        const [l, r] = field.bounds(y, east);
        const x = l + u * (r - l),
          z = field.contact(x, y, east);
        const floor = field.bottom(z),
          top = field.roof(x, y, z);
        const value = floor + w * (top - floor);
        position.setXYZ(k, x, y, value);
        height.setX(k++, value - z);
      }
    }
    height.needsUpdate = position.needsUpdate = true;
    geom.computeVertexNormals();
  };
}

function makeBlock(parent, material) {
  const g = new THREE.Group();
  parent.add(g);
  const nx = 112,
    ny = 100;
  const top = panel(g, material, nx, ny),
    floor = panel(g, material, nx, ny);
  const front = panel(g, material, nx, 1),
    back = panel(g, material, nx, 1);
  const right = panel(g, material, ny, 1),
    left = panel(g, material, ny, 1);
  return (field, east) => {
    g.visible = !east || field.fault;
    if (!g.visible) return;
    top(field, east, (u, v) => [u, v, 1]);
    floor(field, east, (u, v) => [1 - u, v, 0]);
    front(field, east, (u, v) => [u, 0, v]);
    back(field, east, (u, v) => [1 - u, 1, v]);
    left(field, east, (u, v) => [0, 1 - u, v]);
    right(field, east, (u, v) => [1, u, v]);
  };
}

export function makeScene(group) {
  const material = rockMaterial();
  const west = makeBlock(group, material),
    east = makeBlock(group, material);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      color: '#fa6554',
      transparent: true,
      depthWrite: false,
      opacity: 0.36,
      side: THREE.DoubleSide,
    }),
  );
  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(plane.geometry),
    new THREE.LineBasicMaterial({ color: '#9c3735' }),
  );
  plane.add(edge);
  group.add(plane);
  plane.rotation.set(Math.PI / 2, 0, Math.atan2(1, 0.25), 'ZXY');
  plane.scale.set(2 * depth * Math.hypot(1, 0.25), 10, 1);
  const guide = new THREE.GridHelper(22, 22, 0x6698a6, 0x91b4bf);
  guide.rotation.x = Math.PI / 2;
  guide.scale.z = 14 / 22;
  guide.material.transparent = true;
  guide.material.opacity = 0.32;
  guide.position.z = base - 0.3;
  group.add(guide);
  return (field) => {
    material.uniforms.gap.value = field.gap;
    material.uniforms.clipped.value = field.clipped;
    material.uniforms.fault.value = field.fault ? field.faultX(0) : -100;
    west(field, false);
    east(field, true);
    plane.visible = field.fault && !field.clipped;
    plane.position.set(field.faultX(0), 0, 0);
    guide.visible = field.clipped;
    group.position.set(-(field.left + field.right) / 2, 0, field.clipped ? 1.55 : 0);
  };
}
