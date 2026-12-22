// terrain3d.js : the VOLTA buggy driving on dry, wet, snowy and icy roads, for the Traction page.
// Everything it shows comes from the simulation samples it is given (position, heading, wheel speeds, slip, torque): it adds no physics.
// Road surfaces, trees, rocks and mountains are made in Blender by tools/make_terrain.py. Frame: X forward, Y left, Z up, metres.
import * as THREE from "three";
import { GLTFLoader } from "./vendor/three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "./vendor/three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "./vendor/three/addons/utils/BufferGeometryUtils.js";
import { MATS, GLOW, APP_PAINT, sideTex, fenderTex } from "./kart3d.js";

const THEMES = {   // sky top, sky horizon, sun colour, sun power, ambient, landscape, trees, mountains, haze start and end, weather
  summer: { top: 0x2f6fb8, hor: 0xc9dfee, sun: 0xfff0d8, sunI: 3.0, amb: 0.85, land: "grass", snow: false, haze: [90, 620] },
  cold:   { top: 0x4d86bd, hor: 0xe3edf4, sun: 0xfff2e0, sunI: 2.5, amb: 0.8, land: "snow", snow: true, haze: [80, 560] },
  thaw:   { top: 0x7f95a8, hor: 0xd3dde4, sun: 0xf3f6ff, sunI: 1.5, amb: 0.9, land: "snow", snow: true, haze: [50, 420] },
  rain:   { top: 0x4a5661, hor: 0x9ba8b1, sun: 0xdfe8f2, sunI: 1.0, amb: 0.95, land: "grass", snow: false, haze: [25, 300], fall: "rain" },
  snow:   { top: 0x93a5b5, hor: 0xdde5eb, sun: 0xf2f6ff, sunI: 1.2, amb: 0.95, land: "snow", snow: true, haze: [20, 260], fall: "snow" },
  ice:    { top: 0x2d5f96, hor: 0xf0dcc8, sun: 0xffdcb4, sunI: 2.4, amb: 0.75, land: "snow", snow: true, haze: [80, 560] },
};
const SURF = ["", "asphalt", "wet", "snow", "ice"], TILE = { asphalt: 4, wet: 7, snow: 6, ice: 6, grass: 9 };
const HALF = 3.4;                                                            // half width of the road, m
const rand = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const lerp = (a, b, k) => a + (b - a) * k;

export async function create(level, onProgress = () => {}) {
  const coarse = matchMedia("(pointer: coarse)").matches;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  let dpr = Math.min(window.devicePixelRatio || 1, level === "smooth" ? 1 : coarse ? 1.5 : 2), shadows = level !== "smooth" && !coarse;
  renderer.setPixelRatio(dpr); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.setScissorTest(true); renderer.setClearColor(0, 0);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 900); camera.up.set(0, 0, 1);
  scene.fog = new THREE.Fog(0xffffff, 60, 500);
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 30 }); scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x666666, 0.8); scene.add(hemi);

  // ---------- textures ----------
  const tl = new THREE.TextureLoader(), tex = {};
  const load = (n, srgb) => tl.loadAsync(`terrain/${n}.jpg`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = coarse ? 4 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; tex[n] = t; });
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let props, gltf;
  const jobs = [...["asphalt", "wet", "snow", "ice", "grass"].map(n => load(n, true)), ...["asphalt_n", "snow_n", "ice_n", "wet_r"].map(n => load(n)),
    loader.loadAsync("terrain/props.glb").then(g => props = g), loader.loadAsync("model/volta.glb").then(g => gltf = g)];
  let done = 0; for (const j of jobs) j.then(() => onProgress(++done / jobs.length));
  await Promise.all(jobs);
  // surface materials; polygonOffset keeps the road, its lines and the tyre marks from flickering against the ground
  function surface(n, layer = 0, own = false) {
    const c = t => { if (!own || !t) return t; const k = t.clone(); k.matrixAutoUpdate = false; return k; };
    const o = { map: c(tex[n]), polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer };
    if (n === "asphalt") Object.assign(o, { roughness: 0.93, normalMap: c(tex.asphalt_n), normalScale: new THREE.Vector2(.5, .5) });
    if (n === "wet") Object.assign(o, { roughness: 1, roughnessMap: c(tex.wet_r), metalness: 0.1, envMapIntensity: 1.6 });
    if (n === "snow") Object.assign(o, { roughness: 0.96, normalMap: c(tex.snow_n), normalScale: new THREE.Vector2(.55, .55) });
    if (n === "ice") Object.assign(o, { roughness: 0.14, metalness: 0.05, normalMap: c(tex.ice_n), normalScale: new THREE.Vector2(.25, .25), envMapIntensity: 1.3 });
    if (n === "grass") o.roughness = 1;
    return new THREE.MeshStandardMaterial(o);
  }
  const mats = {}; for (const n of ["asphalt", "wet", "snow", "ice"]) mats[n] = surface(n, 2); mats.grassLand = surface("grass"); mats.snowLand = surface("snow");
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const markMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const farMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const propGeo = {}; props.scene.updateMatrixWorld(true); props.scene.traverse(o => { if (o.isMesh) propGeo[o.name] = o.geometry.clone().applyMatrix4(o.matrixWorld); });

  // ---------- sky and reflections of each theme ----------
  const skyGeo = new THREE.SphereGeometry(700, 32, 20); skyGeo.rotateX(Math.PI / 2);
  const pm = new THREE.PMREMGenerator(renderer), skies = {};
  function sky(name) {
    if (skies[name]) return skies[name];
    const T = THEMES[name], g = skyGeo.clone(), p = g.attributes.position, a = new Float32Array(p.count * 3), top = new THREE.Color(T.top), hor = new THREE.Color(T.hor), gr = new THREE.Color(T.land === "snow" ? 0xb9c4ce : 0x4a5238), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / 700; z >= 0 ? c.copy(hor).lerp(top, Math.pow(z, .55)) : c.copy(hor).lerp(gr, Math.min(1, -z * 8)); a.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    const dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); dome.renderOrder = -10;
    const s = new THREE.Scene(); s.add(dome.clone());
    // a bright patch where the sun is gives the paint and the ice something to reflect
    const spot = new THREE.Mesh(new THREE.SphereGeometry(70, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.sun).multiplyScalar(T.sunI * 5) })); spot.position.set(260, 330, 420); s.add(spot);
    const env = pm.fromScene(s, 0.02, 1, 1500).texture;
    const hills = new THREE.Mesh(propGeo[T.snow ? "mountains_snow" : "mountains"], farMat);
    return skies[name] = { dome, hills, env };
  }

  // ---------- the buggy: the same model, paint and decals as the Drive screen, with turning wheels ----------
  const U = { uSide: { value: sideTex() }, uFender: { value: fenderTex() }, uNose: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) } };
  tl.load("parco-nose.png", t => { t.colorSpace = THREE.SRGBColorSpace; U.uNose.value = t; });
  const decals = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vKPos; varying vec3 vKNor;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvKPos = position; vKNor = normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vKPos; varying vec3 vKNor;
uniform sampler2D uSide; uniform sampler2D uFender; uniform sampler2D uNose;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
vec3 kp = vec3(abs(vKPos.x), vKPos.yz); vec3 kn = normalize(vKNor);
// sidepod logos: outer faces, projected along x; mirrored so they read correctly on both sides
if (abs(kn.x) > 0.55 && kp.x > 0.62 && vKPos.y > -0.02 && vKPos.y < 0.78 && vKPos.z > -0.21 && vKPos.z < 0.04) {
  vec2 uv = vec2((vKPos.y + 0.02) / 0.80, (vKPos.z + 0.21) / 0.25); if (vKPos.x < 0.0) uv.x = 1.0 - uv.x;
  vec4 d = texture2D(uSide, uv); diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb, d.a); }
// nose logo (team artwork): top of the nose, upright and readable for someone standing in front of the kart
// (their right is +x, "up" on the nose runs away from them towards +y)
if (kn.z > 0.5 && abs(vKPos.x) < 0.16 && vKPos.y > -1.2 && vKPos.y < -0.965 && vKPos.z > 0.0) {
  vec2 uv = vec2((vKPos.x + 0.16) / 0.32, (vKPos.y + 1.2) / 0.235);
  vec4 d = texture2D(uNose, uv); diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb, d.a); }
// rear fender logos: upper faces above the rear wheels, text running along the fender
if (kn.z > 0.45 && kp.x > 0.59 && kp.x < 0.79 && vKPos.y > 0.9 && vKPos.z > 0.0) {
  vec2 uv = vec2((1.317 - vKPos.y) / 0.30, (kp.x - 0.59) / 0.20);
  if (vKPos.x < 0.0) uv = vec2(1.0 - uv.x, uv.y);
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) { vec4 d = texture2D(uFender, uv); diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb, d.a); } }`);
  };
  const cache = new Map();
  function matOf(name) {
    if (cache.has(name)) return cache.get(name);
    let m;
    if (GLOW[name]) m = new THREE.MeshStandardMaterial({ color: 0, roughness: .4, emissive: new THREE.Color().setRGB(...GLOW[name][0]), emissiveIntensity: GLOW[name][1] * .7 });
    else {
      const [c, metalness, roughness, , opacity = 1] = MATS[name] || MATS.M_Black_Plastic, app = APP_PAINT[name];
      m = new THREE.MeshStandardMaterial({ color: app ? new THREE.Color(app.color) : new THREE.Color().setRGB(...c), metalness: app ? app.metalness : metalness, roughness: app ? app.roughness : roughness });
      if (opacity < 1) Object.assign(m, { transparent: true, opacity, depthWrite: false });
      if (name === "M_Paint_MatteBlack") { m.onBeforeCompile = decals; m.customProgramCacheKey = () => "paint"; }
    }
    m.side = THREE.DoubleSide; cache.set(name, m); return m;
  }
  const floats = a => { const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } return f; };
  const WH = { wheelFL: [.675, -.894], wheelFR: [-.675, -.894], wheelRL: [.675, 1.167], wheelRR: [-.675, 1.167] }, WZ = -.186;
  const groups = {};                                                         // "place|material" -> geometries, merged so the whole car is a few draw calls
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const [c0, n0] = (o.name || "").split("|"), name = (o.material && o.material.name) || n0;
    let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(floats(o.geometry.getAttribute("position")), 3));
    const nr = o.geometry.getAttribute("normal"); if (nr) g.setAttribute("normal", new THREE.BufferAttribute(floats(nr), 3));
    if (o.geometry.index) g.setIndex(new THREE.BufferAttribute(new Uint32Array(o.geometry.index.array), 1)); else g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.applyMatrix4(o.matrixWorld); if (!nr) g.computeVertexNormals();
    let place = "body"; if (WH[c0]) { g.translate(-WH[c0][0], -WH[c0][1], -WZ); place = name === "M_Caliper_Red" ? c0 + ".hub" : c0; }
    (groups[place + "|" + name] ||= []).push(g);
  });
  const car = new THREE.Group(), body = new THREE.Group(), wheels = {}; car.add(body);
  body.position.set(0, -.343, .487); body.rotation.z = 0;                    // origin = centre of gravity (0.6 of the wheelbase behind the front axle), on the ground
  for (const [k, [x, y]] of Object.entries(WH)) { const steer = new THREE.Group(), spin = new THREE.Group(); steer.position.set(x, y, WZ); steer.add(spin); body.add(steer); wheels[k] = { steer, spin }; }
  const tyreMat = {};
  for (const [k, list] of Object.entries(groups)) {
    const [place, name] = k.split("|"), [w, hub] = place.split("."), g = list.length > 1 ? mergeGeometries(list) : list[0]; let m = matOf(name);
    if (name === "M_Tyre" && (w === "wheelRL" || w === "wheelRR")) m = tyreMat[w] = m.clone();
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = !m.transparent; mesh.receiveShadow = place === "body";
    place === "body" ? body.add(mesh) : hub ? wheels[w].steer.add(mesh) : wheels[w].spin.add(mesh);
  }
  for (const w of ["wheelRL", "wheelRR"]) {                                  // chalk marks on the rear tyres make the turning easy to see
    const m = new THREE.MeshBasicMaterial({ color: 0xffb066 }), out = WH[w][0] > 0 ? 1 : -1;
    for (let i = 0; i < 3; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(.012, .035, .085), m), a = i * 2 * Math.PI / 3; q.position.set(out * .118, Math.sin(a) * .245, Math.cos(a) * .245); q.rotation.x = -a; wheels[w].spin.add(q); }
  }
  // soft dark patch under the car (the only shadow on phones) and one torque arrow per rear wheel
  const sc = document.createElement("canvas"); sc.width = sc.height = 128; const sg = sc.getContext("2d"), gd = sg.createRadialGradient(64, 64, 8, 64, 64, 64);
  gd.addColorStop(0, "rgba(0,0,0,.75)"); gd.addColorStop(.6, "rgba(0,0,0,.35)"); gd.addColorStop(1, "rgba(0,0,0,0)"); sg.fillStyle = gd; sg.fillRect(0, 0, 128, 128);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 }));
  blob.position.z = .006; car.add(blob);
  const arrows = [1, -1].map(side => {
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xff8a1f, toneMapped: false });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(.09, 1, .03).translate(0, -.5, 0), m), tip = new THREE.Mesh(new THREE.ConeGeometry(.15, .3, 4).rotateX(Math.PI), m); g.add(bar, tip);
    g.position.set(side * 1.12, .82, .42); car.add(g); return { g, bar, tip, m };
  });
  scene.add(car);

  // ---------- one world per run: road, landscape, trees, tyre marks ----------
  const worlds = [];
  function freeWorld(w) { if (!w) return; scene.remove(w.g); w.g.traverse(o => { if (o.userData.own && o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
  function strip(pts, a, b, z, uvs) {                                        // a ribbon along pts between the lateral positions a (left, +) and b
    const n = pts.length, P = new Float32Array(n * 6), N = new Float32Array(n * 6), T = new Float32Array(n * 4), I = [];
    for (let i = 0; i < n; i++) { const p = pts[i], sx = -Math.sin(p.h), sy = Math.cos(p.h);
      for (let k = 0; k < 2; k++) { const l = k ? b : a, x = p.x + sx * l, y = p.y + sy * l; P.set([x, y, z], i * 6 + k * 3); N[i * 6 + k * 3 + 2] = 1; T.set([x / uvs, y / uvs], i * 4 + k * 2); }
      if (i) { const q = i * 2; I.push(q - 2, q - 1, q, q - 1, q + 1, q); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.BufferAttribute(T, 2)); g.setIndex(I); return g;
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), E = new THREE.Euler();
  function setWorld(i, run, theme, grade = 0) {
    freeWorld(worlds[i]); const g = new THREE.Group(), T = THEMES[theme], road = run.road, w = worlds[i] = { g, theme, run, grade };
    const add = (geo, mat, rec = true) => { const m = new THREE.Mesh(geo, mat); m.userData.own = true; m.receiveShadow = rec; g.add(m); return m; };
    const c = road[Math.floor(road.length / 2)], land = new THREE.PlaneGeometry(1500, 1500), uv = land.attributes.uv, ps = land.attributes.position;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ps.getX(k) / TILE[T.land], ps.getY(k) / TILE[T.land]);
    const lm = add(land, mats[T.land + "Land"]); lm.position.set(c.x, c.y, -.03);
    for (const side of [0, 1]) {                                             // left and right half can have different surfaces
      let a = 0; const key = side ? "rR" : "rL";
      for (let k = 1; k <= road.length; k++) if (k === road.length || road[k][key] !== road[a][key]) {
        const seg = road.slice(a, Math.min(k + 1, road.length)); if (seg.length > 1) { const n = SURF[road[a][key]]; add(strip(seg, side ? 0 : HALF, side ? -HALF : 0, 0, TILE[n]), mats[n]); } a = k; }
    }
    const lines = [];                                                        // painted lines: hidden under snow
    const painted = p => p.rL !== 3 && p.rR !== 3;
    for (const [l0, l1] of [[HALF - .12, HALF - .26], [-HALF + .26, -HALF + .12]]) { let a = 0; for (let k = 1; k <= road.length; k++) if (k === road.length || painted(road[k]) !== painted(road[a])) { if (painted(road[a]) && k - a > 1) lines.push(strip(road.slice(a, k), l0, l1, .004, 1)); a = k; } }
    for (let k = 0; k + 4 < road.length; k += 12) if (painted(road[k])) lines.push(strip(road.slice(k, k + 5), .06, -.06, .004, 1));
    if (lines.length) add(mergeGeometries(lines), lineMat);
    // trees, rocks and posts, always the same places, never on the road
    const rnd = rand(91 + i * 0), P = { pine: [], rock: [], post: [] }, near = (x, y) => { let d = 1e9; for (let k = 0; k < road.length; k += 6) d = Math.min(d, (road[k].x - x) ** 2 + (road[k].y - y) ** 2); return Math.sqrt(d); };
    const count = level === "smooth" ? 90 : 210;
    for (let k = 0; k < count; k++) { const p = road[Math.floor(rnd() * road.length)], l = (rnd() < .5 ? -1 : 1) * (7.5 + 60 * rnd() ** 1.7), x = p.x - Math.sin(p.h) * l + (rnd() - .5) * 30, y = p.y + Math.cos(p.h) * l + (rnd() - .5) * 30;
      if (near(x, y) > 6.5) P[rnd() < .8 ? "pine" : "rock"].push([x, y, rnd() * 6.3, .75 + rnd() * .9]); }
    for (let k = 0; k < road.length; k += 16) for (const s of [-1, 1]) { const p = road[k]; P.post.push([p.x - Math.sin(p.h) * s * (HALF + (s > 0 ? 3.2 : .55)), p.y + Math.cos(p.h) * s * (HALF + (s > 0 ? 3.2 : .55)), p.h, 1]); }
    for (const [n, list] of Object.entries(P)) { if (!list.length) continue;
      const m = new THREE.InstancedMesh(propGeo[n === "post" ? n : n + (T.snow ? "_snow" : "")], propMat, list.length);
      list.forEach(([x, y, a, s], k) => m.setMatrixAt(k, M4.compose(V.set(x, y, -.03), Q.setFromEuler(E.set(0, grade, 0, "YXZ")).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a)), S3.setScalar(s))));   // trees stand upright on the hill
      m.frustumCulled = false; g.add(m); }
    // tyre marks of the rear wheels, drawn up to the current time: dark where a wheel slides, light tracks on snow
    const S = run.S, n = S.length, mp = new Float32Array(n * 12), mc = new Float32Array(n * 16), mi = [];
    for (let k = 0; k < n; k++) { const q = S[k], ch = Math.cos(q.psi), sh = Math.sin(q.psi);
      [[.608, q.sL, q.rL], [-.608, q.sR, q.rR]].forEach(([l, sl, rd], e) => { const x = q.X - ch * .788 - sh * l, y = q.Y - sh * .788 + ch * l, moving = Math.max(q.v, q.wL, q.wR) > 3;
        const al = rd === 3 ? .30 : moving ? Math.min(.75, Math.max(0, (Math.abs(sl) - .07) * (rd === 4 ? .9 : 2.2))) : 0, cc = rd === 3 ? [.42, .47, .54] : rd === 4 ? [.93, .97, 1] : [.02, .02, .02];
        for (let s = 0; s < 2; s++) { const o = k * 4 + e * 2 + s, f = s ? -.09 : .09; mp.set([x - sh * f, y + ch * f, .008], o * 3); mc.set([...cc, al], o * 4); }
        if (k) { const o = k * 4 + e * 2; mi.push(o - 4, o - 3, o, o - 3, o + 1, o); } }); }
    const mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(mp, 3)); mg.setAttribute("color", new THREE.BufferAttribute(mc, 4)); mg.setIndex(mi);
    w.marks = add(mg, markMat, false); w.marks.frustumCulled = false; g.rotation.y = -grade; scene.add(g);
  }

  // ---------- open test field for free driving: the ground moves with the car, the texture stays where it is ----------
  let field = null;
  function setField(rL, rR, theme) {
    if (!field) {
      field = { g: new THREE.Group(), halves: [], key: "" }; scene.add(field.g);
      const cross = new THREE.PlaneGeometry(.18, 1.1), dots = field.dots = new THREE.InstancedMesh(cross, new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 256); dots.frustumCulled = false; field.g.add(dots);
      field.posts = new THREE.InstancedMesh(propGeo.post, propMat, 64); field.posts.frustumCulled = false; field.g.add(field.posts);
    }
    field.theme = theme; const key = rL + "-" + rR; if (field.key === key) return; field.key = key;
    // each surface is made once per side and then only shown or hidden, so changing the road while driving never stutters
    for (const h of field.halves) h.visible = false;
    field.halves = [rL, rR].map((r, k) => { const id = k + "-" + r; let m = (field.pool ||= {})[id]; if (!m) { const n = SURF[r]; m = field.pool[id] = new THREE.Mesh(new THREE.PlaneGeometry(900, 450).translate(0, k ? -225 : 225, 0), surface(n, 0, true)); m.receiveShadow = true; m.userData.tile = TILE[n];
      const uv = m.geometry.attributes.uv, p = m.geometry.attributes.position; for (let j = 0; j < uv.count; j++) uv.setXY(j, p.getX(j), p.getY(j)); field.g.add(m); } m.visible = true; return m; });
  }

  // ---------- spray, snowfall and rain: worked out from the time alone, so pausing and stepping back stay exact ----------
  const SP = 420, spP = new Float32Array(SP * 3), spC = new Float32Array(SP * 4), spG = new THREE.BufferGeometry(); spG.setAttribute("position", new THREE.BufferAttribute(spP, 3)); spG.setAttribute("color", new THREE.BufferAttribute(spC, 4));
  const puffC = document.createElement("canvas"); puffC.width = puffC.height = 32; { const p = puffC.getContext("2d"), r = p.createRadialGradient(16, 16, 1, 16, 16, 16); r.addColorStop(0, "#fff"); r.addColorStop(1, "rgba(255,255,255,0)"); p.fillStyle = r; p.fillRect(0, 0, 32, 32); }
  const puff = new THREE.CanvasTexture(puffC), spray = new THREE.Points(spG, new THREE.PointsMaterial({ size: .34, map: puff, vertexColors: true, transparent: true, depthWrite: false })); spray.frustumCulled = false; scene.add(spray);
  const h1 = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  function setSpray(hist, t) {                                               // hist(t) gives the car state at an earlier time
    let o = 0; const step = .018, N = 35;
    for (let k = 0; k < N && o < SP; k++) { const te = (Math.floor(t / step) - k) * step, age = t - te; if (te <= 0) break; const q = hist(te); if (!q) break;
      [[.608, q.sL, q.rL, q.wL], [-.608, q.sR, q.rR, q.wR]].forEach(([l, sl, rd, wv], e) => {
        const slide = Math.abs(wv - q.v) / 3.6, power = Math.min(1, slide / 5), amt = rd === 2 ? Math.max(power, Math.min(.5, q.v / 60)) : rd === 1 ? (Math.abs(sl) > .15 ? power : 0) : power;
        for (let j = 0; j < 6 && o < SP; j++, o++) { const r = te * 977 + e * 31 + j * 7.3, a = h1(r), b = h1(r + 1), c = h1(r + 2), back = -(1 + 3.5 * a) * Math.sign(wv - q.v || 1) * Math.min(1, slide / 4 + .3), up = (rd === 1 ? .6 : 1.6) * (.4 + b), ch = Math.cos(q.psi), sh = Math.sin(q.psi);
          const x0 = q.X - ch * .95 - sh * (l + (c - .5) * .3), y0 = q.Y - sh * .95 + ch * (l + (c - .5) * .3), out = (l > 0 ? 1 : -1) * c * 1.1;
          spP[o * 3] = x0 + (ch * back - sh * out) * age; spP[o * 3 + 1] = y0 + (sh * back + ch * out) * age; spP[o * 3 + 2] = Math.max(.03, .1 + up * age - (rd === 1 ? 0 : 4.2) * age * age);
          const w = rd === 1 ? .62 : rd === 2 ? .8 : .97; spC[o * 4] = w; spC[o * 4 + 1] = w; spC[o * 4 + 2] = Math.min(1, w + .04); spC[o * 4 + 3] = amt * (1 - age / (step * N)) * .6; } }); }
    for (; o < SP; o++) spC[o * 4 + 3] = 0;
    spG.attributes.position.needsUpdate = spG.attributes.color.needsUpdate = true;
  }
  const FN = level === "smooth" ? 350 : 800, seeds = Float32Array.from({ length: FN * 3 }, (_, i) => h1(i + 3)), box = [26, 26, 12];
  const flakesG = new THREE.BufferGeometry(); flakesG.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FN * 3), 3));
  const flakes = new THREE.Points(flakesG, new THREE.PointsMaterial({ size: .085, map: puff, color: 0xffffff, transparent: true, opacity: .9, depthWrite: false })); flakes.frustumCulled = false; scene.add(flakes);
  const dropsG = new THREE.BufferGeometry(); dropsG.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FN * 6), 3));
  const drops = new THREE.LineSegments(dropsG, new THREE.LineBasicMaterial({ color: 0xcfdde8, transparent: true, opacity: .34 })); drops.frustumCulled = false; scene.add(drops);
  const wrap = (x, c, w) => c + ((((x - c + w / 2) % w) + w) % w) - w / 2;
  function setFall(kind, t) {
    flakes.visible = kind === "snow"; drops.visible = kind === "rain"; if (!kind) return; const c = camera.position, a = (kind === "snow" ? flakesG : dropsG).attributes.position;
    for (let i = 0; i < FN; i++) { const sw = kind === "snow" ? Math.sin(t * 1.3 + i) * .4 : 0, x = wrap(seeds[i * 3] * box[0] + sw, c.x, box[0]), y = wrap(seeds[i * 3 + 1] * box[1] - t * .8, c.y, box[1]), z = wrap(seeds[i * 3 + 2] * box[2] - t * (kind === "snow" ? 1.6 : 13), c.z, box[2]);
      if (kind === "snow") a.setXYZ(i, x, y, z); else { a.setXYZ(i * 2, x, y, z); a.setXYZ(i * 2 + 1, x, y + .02, z + .5); } }
    a.needsUpdate = true;
  }

  // ---------- drawing ----------
  let W = 0, H = 0, cam = "chase", current = "";
  function resize(w, h) { if (w === W && h === H) return; W = w; H = h; renderer.setSize(w, h, false); }
  function useTheme(name) {
    if (current === name) return; const T = THEMES[name], s = sky(name); if (current) { scene.remove(skies[current].dome, skies[current].hills); } current = name;
    scene.add(s.dome, s.hills); scene.environment = s.env; scene.environmentIntensity = T.amb; scene.fog.color.set(T.hor); [scene.fog.near, scene.fog.far] = T.haze;
    sun.color.set(T.sun); sun.intensity = T.sunI; hemi.color.set(T.hor); hemi.groundColor.set(T.land === "snow" ? 0xaab4be : 0x59603f); hemi.intensity = T.amb * .9;
  }
  const slipCol = s => s > .15 ? [0xff2a1a, .85] : s > .06 ? [0xffc400, .35] : [0, 0];
  const G = new THREE.Matrix4(), look = new THREE.Vector3();
  function pose(st, grade) {
    G.makeRotationY(-grade); car.position.set(st.X, st.Y, 0).applyMatrix4(G); car.quaternion.setFromRotationMatrix(G).multiply(Q.setFromAxisAngle(V.set(0, 0, 1), st.psi + Math.PI / 2));
    // wheels: turning angles come from the simulated wheel speeds; front wheels steer with Ackermann angles
    wheels.wheelRL.spin.rotation.x = st.thL; wheels.wheelRR.spin.rotation.x = st.thR; wheels.wheelFL.spin.rotation.x = wheels.wheelFR.spin.rotation.x = st.thF;
    const tn = Math.tan(st.d); wheels.wheelFL.steer.rotation.z = Math.atan(1.97 * tn / (1.97 - .624 * tn)); wheels.wheelFR.steer.rotation.z = Math.atan(1.97 * tn / (1.97 + .624 * tn));
    const slow = Math.max(st.v, st.wL, st.wR) < 3;
    [["wheelRL", st.sL, st.TL], ["wheelRR", st.sR, st.TR]].forEach(([w, s, q], k) => { const [c, e] = slow ? [0, 0] : slipCol(Math.abs(s)); tyreMat[w].emissive.set(c); tyreMat[w].emissiveIntensity = e;
      const a = arrows[k], len = Math.abs(q) / 35 * 1.25; a.g.visible = len > .03; a.g.rotation.z = q < 0 ? Math.PI : 0; a.bar.scale.y = Math.max(.01, len); a.tip.position.y = -len; a.tip.scale.setScalar(Math.min(1, .35 + len * 1.6)); a.m.color.set(q < 0 ? 0x2fbf4a : 0xff8a1f); });
  }
  function aim(st, grade, h, asp) {                                          // h: heading of the road, so a spinning car is seen to spin
    const ch = Math.cos(h), sh = Math.sin(h), at = (f, l, z) => new THREE.Vector3(st.X + ch * f - sh * l, st.Y + sh * f + ch * l, z).applyMatrix4(G), k = asp < 1.35 ? 1.2 : 1;
    camera.up.set(0, 0, 1);
    if (cam === "side") { camera.position.copy(at(-.6, 5.6 * k, 1.05)); look.copy(at(.1, 0, .45)); }
    else if (cam === "wheel") { camera.position.copy(at(-2.7, 2.15, .62)); look.copy(at(-.55, .35, .3)); }
    else if (cam === "top") { camera.position.copy(at(.6, 0, 9.5 * k)); look.copy(at(.61, 0, 0)); camera.up.set(ch, sh, 0); }
    else { camera.position.copy(at(-5.3 * k, 1.9 * k, 2.05 * k)); look.copy(at(1.1, -.1, .35)); }
    camera.aspect = asp; camera.updateProjectionMatrix(); camera.lookAt(look);
  }
  let slowN = 0, lastT = 0;
  // views: [{ i (world) or field: true, st, hist, x, y, w, h }] in CSS pixels from the top left
  function draw(views) {
    const now = performance.now(), gap = now - lastT; lastT = now;           // too slow for this device: lighter shadows first, then fewer pixels
    if (gap < 400) { slowN = gap > 42 ? slowN + 1 : Math.max(0, slowN - 1); if (slowN > 18) { slowN = 0; if (shadows) { shadows = false; renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); } else if (dpr > 1) renderer.setPixelRatio(dpr = Math.max(1, dpr - .5)); } }
    for (const v of views) {
      const w = v.field ? field : worlds[v.i], st = v.st; if (!w) continue;
      for (const k of worlds) if (k) k.g.visible = k === w; if (field) field.g.visible = w === field;
      useTheme(w.theme); const grade = w.grade || 0; pose(st, grade); aim(st, grade, v.heading, v.w / v.h);
      const s = skies[w.theme]; s.dome.position.copy(camera.position); s.hills.position.set(car.position.x, car.position.y, car.position.z - (grade ? 60 : 0));
      sun.target.position.copy(car.position); sun.position.copy(car.position).add(V.set(6, 7.5, 11));
      spray.rotation.y = -grade; setSpray(v.hist, st.t); setFall(THEMES[w.theme].fall, st.t);
      if (w.marks) w.marks.geometry.setDrawRange(0, Math.max(0, Math.min(w.run.S.length - 1, Math.floor(st.t * 100))) * 12);
      if (v.field) {
        const c = Math.cos(st.psi), n = Math.sin(st.psi);
        for (const h of field.halves) { h.position.set(st.X, st.Y, 0); h.rotation.z = st.psi; const q = 1 / h.userData.tile; for (const k of ["map", "normalMap", "roughnessMap"]) if (h.material[k]) h.material[k].matrix.set(c * q, -n * q, st.X * q, n * q, c * q, st.Y * q, 0, 0, 1); }
        let k = 0; const gx = Math.round(st.X / 8), gy = Math.round(st.Y / 8); Q.identity(); S3.setScalar(1);
        for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) field.dots.setMatrixAt(k++, M4.compose(V.set((gx + i) * 8, (gy + j) * 8, .01), Q, S3)); field.dots.instanceMatrix.needsUpdate = true;
        k = 0; const px = Math.round(st.X / 24), py = Math.round(st.Y / 24); for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) field.posts.setMatrixAt(k++, M4.compose(V.set((px + i) * 24 + 12, (py + j) * 24 + 12, 0), Q, S3)); field.posts.instanceMatrix.needsUpdate = true;
      }
      const y = H - v.y - v.h; renderer.setViewport(v.x, y, v.w, v.h); renderer.setScissor(v.x, y, v.w, v.h); renderer.render(scene, camera);
    }
  }
  function clear() { renderer.setScissor(0, 0, W, H); renderer.setViewport(0, 0, W, H); renderer.clear(); }
  return { canvas, resize, setWorld, setField, draw, clear, set camera(v) { cam = v; }, get info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, dpr, shadows }; } };
}
