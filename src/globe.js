// The globe: a dark Earth with a live terminator, coastlines, city lights,
// quake markers and rings, the ISS and its orbit, and the Moon.
import {
  WebGLRenderer, Scene, PerspectiveCamera, SphereGeometry, Mesh, ShaderMaterial, BackSide,
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, LineSegments, Points, Line, Vector3, Color,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toXYZ, D2R } from './astro.js';
import { norm } from './composer.js';

const TERM = /* glsl */`
  float dawnSide(vec3 n, vec3 s) {
    vec3 e = cross(vec3(0.0, 1.0, 0.0), n);
    float l = length(e);
    return l > 1e-4 ? dot(e / l, s) : 0.0;
  }`;

const GLOBE_V = `varying vec3 vN; void main(){ vN = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GLOBE_F = `uniform vec3 uSun; varying vec3 vN; ${TERM}
  void main(){
    vec3 n = normalize(vN);
    float mu = dot(n, uSun);
    vec3 col = mix(vec3(0.014, 0.02, 0.042), vec3(0.05, 0.085, 0.15), smoothstep(-0.08, 0.35, mu));
    float core = exp(-pow((mu + 0.0145) / 0.018, 2.0));
    float halo = exp(-pow((mu + 0.0145) / 0.07, 2.0));
    float rising = smoothstep(-0.15, 0.15, dawnSide(n, uSun));
    vec3 dusk = vec3(0.5, 0.38, 0.86), dawn = vec3(1.0, 0.7, 0.36);
    col += core * mix(dusk * 0.22, dawn * 0.7, rising) + halo * mix(dusk * 0.05, dawn * 0.11, rising);
    gl_FragColor = vec4(col, 1.0);
  }`;

const ATMO_V = `varying vec3 vNv; varying vec3 vPw; varying vec3 vN;
  void main(){ vNv = normalize(normalMatrix * normal); vN = normalize(position); vPw = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const ATMO_F = `uniform vec3 uSun; uniform float uWind; uniform float uTension; uniform float uPulse; varying vec3 vNv; varying vec3 vPw; varying vec3 vN;
  void main(){
    vec3 v = normalize((viewMatrix * vec4(vPw - cameraPosition, 0.0)).xyz);
    float i = pow(max(0.0, 0.1 + dot(vNv, v)), 3.2) * (0.8 + 0.55 * uWind);
    float lit = 0.3 + 0.7 * smoothstep(-0.35, 0.4, dot(vN, uSun));
    vec3 c = mix(vec3(0.33, 0.55, 1.0), vec3(0.6, 0.44, 1.0), uTension * 0.65);
    gl_FragColor = vec4(c * i * lit + vec3(1.0, 0.8, 0.9) * i * uPulse * 1.6, 1.0);
  }`;

const COAST_V = `uniform vec3 uSun; varying float vMu; void main(){ vMu = dot(normalize(position), uSun); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const COAST_F = `varying float vMu; void main(){
    vec3 c = mix(vec3(0.24, 0.36, 0.62) * 0.75, vec3(0.6, 0.76, 0.98), smoothstep(-0.1, 0.3, vMu));
    gl_FragColor = vec4(c, 0.55);
  }`;

const CITY_V = `uniform vec3 uSun; uniform float uPx; uniform float uScale; attribute float aPop;
  varying float vNight; varying float vDawn; varying float vPop; ${TERM}
  void main(){
    vec3 n = normalize(position);
    float mu = dot(n, uSun);
    vNight = smoothstep(0.02, -0.1, mu);
    vDawn = exp(-pow((mu + 0.0145) / 0.03, 2.0)) * step(0.0, dawnSide(n, uSun));
    vPop = aPop;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (1.0 + 2.6 * aPop) * (1.0 + 1.4 * vDawn) * uPx * (uScale / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const CITY_F = `varying float vNight; varying float vDawn; varying float vPop;
  void main(){
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    vec3 c = mix(vec3(0.5, 0.6, 0.78) * 0.16, vec3(1.0, 0.76, 0.46) * (0.35 + 0.65 * vPop), vNight);
    c = mix(c, vec3(1.0, 0.86, 0.56) * 1.25, vDawn);
    gl_FragColor = vec4(c * a, a);
  }`;

const QUAKE_V = `uniform float uNow; uniform float uPx; uniform float uScale;
  attribute float aT; attribute float aMag; attribute float aDepth; varying float vA; varying vec3 vC;
  void main(){
    float age = uNow - aT;
    float fresh = exp(-max(age, 0.0) / 5400.0);
    vA = step(0.0, age) * (0.22 + 0.78 * fresh) * (1.0 - smoothstep(72000.0, 86400.0, age));
    vC = mix(vec3(1.0, 0.6, 0.42), vec3(0.66, 0.52, 1.0), clamp(aDepth / 300.0, 0.0, 1.0));
    float m = clamp((aMag + 1.0) / 8.0, 0.0, 1.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = step(0.0, age) * (1.6 + 10.0 * m * m) * uPx * (uScale / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const QUAKE_F = `varying float vA; varying vec3 vC;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    float a = (smoothstep(0.5, 0.38, d) * 0.6 + smoothstep(0.22, 0.0, d)) * vA;
    gl_FragColor = vec4(vC * a, a);
  }`;

const RING_V = `attribute float aTheta; attribute float aSide; uniform vec3 uN; uniform vec3 uU; uniform vec3 uV;
  uniform float uAlpha; uniform float uWidth; varying float vSide;
  void main(){
    float a = max(uAlpha - aSide * uWidth, 0.0);
    vec3 p = cos(a) * uN + sin(a) * (cos(aTheta) * uU + sin(aTheta) * uV);
    vSide = aSide;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p * 1.0045, 1.0);
  }`;
const RING_F = `uniform vec3 uColor; uniform float uOpacity; varying float vSide;
  void main(){ float f = 1.0 - vSide; f *= f; gl_FragColor = vec4(uColor * f * uOpacity, f * uOpacity); }`;

const ISS_V = `uniform float uPx; uniform float uSize; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = uSize * uPx; gl_Position = projectionMatrix * mv; }`;
const ISS_F = `uniform vec3 uColor; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a = a * a + smoothstep(0.12, 0.0, d); gl_FragColor = vec4(uColor * a, a); }`;
const TRACK_V = `attribute float aK; varying float vK; void main(){ vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const TRACK_F = `uniform vec3 uColor; varying float vK; void main(){ float a = vK < 0.0 ? 0.5 * (1.0 + vK) : 0.16 * (1.0 - vK); gl_FragColor = vec4(uColor * a, a); }`;

const AURORA_V = `uniform vec3 uSun; uniform float uPx; uniform float uScale; uniform float uTime;
  attribute float aV; attribute float aSeed; varying float vA; varying float vHi;
  void main(){
    vec3 n = normalize(position);
    float night = smoothstep(0.1, -0.15, dot(n, uSun));
    float flicker = 0.72 + 0.28 * sin(uTime * (0.6 + aSeed) + aSeed * 6.2831);
    vA = pow(aV, 0.8) * (0.25 + 0.75 * night) * flicker;
    vHi = aV;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (3.0 + 7.0 * aV) * uPx * (uScale / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const AURORA_F = `varying float vA; varying float vHi;
  void main(){
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA;
    vec3 c = mix(vec3(0.3, 1.0, 0.55), vec3(0.75, 0.45, 1.0), smoothstep(0.55, 1.0, vHi) * 0.5);
    gl_FragColor = vec4(c * a * 0.8, a);
  }`;
const SPARK_V = `uniform float uNow; uniform float uPx; attribute float aT; varying float vA;
  void main(){ float age = uNow - aT; vA = age < 0.0 ? 0.0 : exp(-age / 1.1);
    vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = 5.0 * uPx * vA; gl_Position = projectionMatrix * mv; }`;
const SPARK_F = `varying float vA; void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA * 0.7; gl_FragColor = vec4(vec3(0.95, 0.9, 0.8) * a, a); }`;

const MOON_V = `varying vec3 vN; void main(){ vN = normalize(normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const MOON_F = `uniform vec3 uSun; varying vec3 vN; void main(){ float b = smoothstep(-0.04, 0.2, dot(normalize(vN), uSun)); gl_FragColor = vec4(mix(vec3(0.04, 0.045, 0.06), vec3(0.86, 0.86, 0.82), b), 1.0); }`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending };


export function measureCanvasSize(canvas, win = globalThis) {
  const vv = win.visualViewport;
  const w = Math.round(canvas.clientWidth || (vv && vv.width) || win.innerWidth || 0);
  const h = Math.round(canvas.clientHeight || (vv && vv.height) || win.innerHeight || 0);
  return { w, h };
}

export function applyMeasuredSize(view, w, h, win = globalThis) {
  if (!(w > 0 && h > 0)) return false;
  const px = Math.min(win.devicePixelRatio || 1, 2);
  // Cheap no-op: the safety rAF / 300 ms remesures, and most animation frames, hit this.
  if (view._appliedW === w && view._appliedH === h && view.px === px) return false;
  if (px !== view.px) {
    view.px = px;
    view.renderer.setPixelRatio(px);
    if (view.uPx) view.uPx.value = px;
  }
  view.renderer.setSize(w, h, false);
  view.camera.aspect = w / h;
  // on tall screens lift the globe so the bottom controls don't cover it
  if (w / h < 0.8) view.camera.setViewOffset(w, h, 0, Math.round(h * 0.05), w, h);
  else view.camera.clearViewOffset();
  view.camera.updateProjectionMatrix();
  const half = Math.min(19 * D2R, Math.atan(Math.tan(19 * D2R) * view.camera.aspect));
  view.fit = 1.08 / Math.sin(half);
  view.uScale.value = view.fit - 1;
  view.controls.minDistance = 1.45;
  view.controls.maxDistance = view.fit * 1.7;
  view._appliedW = w;
  view._appliedH = h;
  if (!view.placed) return true;
  // Instantly: do not lerp the camera in or out after a rotation.
  view.camera.position.setLength(view.fit);
  return true;
}

// three.js resizeRendererToDisplaySize: if the canvas box changed, fix the
// drawing buffer and camera before the next pixel is drawn.
export function syncRendererToCanvas(view, win = globalThis) {
  const { w, h } = measureCanvasSize(view.canvas, win);
  return applyMeasuredSize(view, w, h, win);
}

export function scheduleResizeFollowups(apply, hook) {
  if (hook.rafId) hook.cancelAnimationFrame(hook.rafId);
  hook.rafId = hook.requestAnimationFrame(() => { hook.rafId = 0; apply(); });
  if (hook.timeoutId) hook.clearTimeout(hook.timeoutId);
  hook.timeoutId = hook.setTimeout(() => { hook.timeoutId = 0; apply(); }, 300);
}

export class GlobeView {
  constructor(canvas, { cities, coast }) {
    this.canvas = canvas;
    this.reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.px = Math.min(window.devicePixelRatio || 1, 2);
    r.setPixelRatio(this.px);
    r.setClearColor(0x03050b, 1);
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(38, 1, 0.05, 100);
    this.base = Date.now() - 3 * 86400000;
    this.sun = new Vector3(1, 0, 0);
    this.uSun = { value: this.sun };
    this.uPx = { value: this.px };
    this.uScale = { value: 2.2 };
    this.uNow = { value: 0 };
    this.uWind = { value: 0 };
    this.uTension = { value: 0 };
    this.uPulse = { value: 0 };
    this.uTime = { value: 0 };

    this.scene.add(new Mesh(new SphereGeometry(1, 128, 64),
      new ShaderMaterial({ uniforms: { uSun: this.uSun }, vertexShader: GLOBE_V, fragmentShader: GLOBE_F })));
    this.scene.add(new Mesh(new SphereGeometry(1.11, 96, 48),
      new ShaderMaterial({ uniforms: { uSun: this.uSun, uWind: this.uWind, uTension: this.uTension, uPulse: this.uPulse }, vertexShader: ATMO_V, fragmentShader: ATMO_F, side: BackSide, ...additive })));
    this.auroraMat = new ShaderMaterial({ uniforms: { uSun: this.uSun, uPx: this.uPx, uScale: this.uScale, uTime: this.uTime }, vertexShader: AURORA_V, fragmentShader: AURORA_F, ...additive });
    this.auroraPoints = null;
    // Wikipedia sparks: a ring buffer of points in the atmosphere (not locations)
    const SP = 96, sp = [], st = [];
    for (let k = 0; k < SP; k++) { sp.push(0, 0, 0); st.push(-1e6); }
    this.sparkGeo = new BufferGeometry();
    this.sparkGeo.setAttribute('position', new Float32BufferAttribute(sp, 3));
    this.sparkGeo.setAttribute('aT', new Float32BufferAttribute(st, 1));
    const spark = new Points(this.sparkGeo, new ShaderMaterial({ uniforms: { uNow: this.uNow, uPx: this.uPx }, vertexShader: SPARK_V, fragmentShader: SPARK_F, ...additive }));
    spark.frustumCulled = false;
    this.scene.add(spark);
    this.sparkNext = 0;

    // coastlines
    const seg = [];
    for (const line of coast) {
      for (let i = 0; i + 3 < line.length; i += 2) {
        seg.push(...toXYZ(line[i + 1], line[i], 1.0015), ...toXYZ(line[i + 3], line[i + 2], 1.0015));
      }
    }
    const cg = new BufferGeometry();
    cg.setAttribute('position', new Float32BufferAttribute(seg, 3));
    this.scene.add(new LineSegments(cg, new ShaderMaterial({
      uniforms: { uSun: this.uSun }, vertexShader: COAST_V, fragmentShader: COAST_F, transparent: true, depthWrite: false })));

    // city lights
    const pos = [], pop = [];
    for (const c of cities) { pos.push(...toXYZ(c[3], c[4], 1.0025)); pop.push(norm(Math.log10(c[5]), 4.6, 7.3)); }
    const pg = new BufferGeometry();
    pg.setAttribute('position', new Float32BufferAttribute(pos, 3));
    pg.setAttribute('aPop', new Float32BufferAttribute(pop, 1));
    this.scene.add(new Points(pg, new ShaderMaterial({
      uniforms: { uSun: this.uSun, uPx: this.uPx, uScale: this.uScale }, vertexShader: CITY_V, fragmentShader: CITY_F, ...additive })));

    // quake markers (rebuilt when the set changes)
    this.quakeMat = new ShaderMaterial({ uniforms: { uNow: this.uNow, uPx: this.uPx, uScale: this.uScale }, vertexShader: QUAKE_V, fragmentShader: QUAKE_F, ...additive });
    this.quakePoints = null;

    // rings share one strip geometry
    const N = 128, th = [], side = [], idx = [];
    for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; th.push(a, a); side.push(0, 1); }
    for (let i = 0; i < N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    this.ringGeo = new BufferGeometry();
    this.ringGeo.setAttribute('position', new Float32BufferAttribute(new Array(th.length * 3).fill(0), 3));
    this.ringGeo.setAttribute('aTheta', new Float32BufferAttribute(th, 1));
    this.ringGeo.setAttribute('aSide', new Float32BufferAttribute(side, 1));
    this.ringGeo.setIndex(idx);
    this.rings = [];

    // ISS + orbit track
    const ig = new BufferGeometry();
    ig.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
    this.issColor = { value: new Color(0.8, 0.95, 1.0) };
    this.issSize = { value: 16 };
    this.issPoint = new Points(ig, new ShaderMaterial({ uniforms: { uPx: this.uPx, uSize: this.issSize, uColor: this.issColor }, vertexShader: ISS_V, fragmentShader: ISS_F, ...additive }));
    this.issPoint.visible = false;
    this.scene.add(this.issPoint);
    const tg = new BufferGeometry();
    const K = 181, kk = [];
    for (let i = 0; i < K; i++) kk.push((i - 90) / 90);
    tg.setAttribute('position', new Float32BufferAttribute(new Array(K * 3).fill(0), 3));
    tg.setAttribute('aK', new Float32BufferAttribute(kk, 1));
    this.track = new Line(tg, new ShaderMaterial({ uniforms: { uColor: { value: new Color(0.62, 0.9, 1.0) } }, vertexShader: TRACK_V, fragmentShader: TRACK_F, ...additive }));
    this.track.visible = false;
    this.scene.add(this.track);

    // Moon (not to scale: placed just outside the globe in its true direction)
    this.moon = new Mesh(new SphereGeometry(0.045, 32, 16), new ShaderMaterial({ uniforms: { uSun: this.uSun }, vertexShader: MOON_V, fragmentShader: MOON_F }));
    this.moon.visible = false;
    this.scene.add(this.moon);

    // controls
    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.enablePan = false;
    c.rotateSpeed = 0.5;
    c.zoomSpeed = 0.6;
    c.autoRotate = !this.reduced;
    c.autoRotateSpeed = 0.12;   // one turn ≈ 8 min
    let idle = null;
    c.addEventListener('start', () => { c.autoRotate = false; clearTimeout(idle); });
    c.addEventListener('end', () => { clearTimeout(idle); if (!this.reduced) idle = setTimeout(() => { c.autoRotate = true; }, 20000); });

    this._resizeHook = {
      requestAnimationFrame: (fn) => requestAnimationFrame(fn),
      cancelAnimationFrame: (id) => cancelAnimationFrame(id),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
    };
    this.resize();
    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    if (typeof ResizeObserver === 'function') {
      this._ro = new ResizeObserver(onResize);
      this._ro.observe(this.canvas.parentElement || this.canvas);
    }
  }

  resize() {
    const { w, h } = measureCanvasSize(this.canvas);
    applyMeasuredSize(this, w, h);
    // iOS Safari often reports the old innerHeight on the first resize / orientationchange.
    // Re-measure on the next frame and again after layout has settled; apply is a no-op if the size is unchanged.
    scheduleResizeFollowups(() => {
      const box = measureCanvasSize(this.canvas);
      applyMeasuredSize(this, box.w, box.h);
    }, this._resizeHook);
  }

  lookAt(lat, lon) {
    this.camera.position.set(...toXYZ(lat, lon, this.fit));
    this.camera.lookAt(0, 0, 0);
    this.placed = true;
  }

  // Solar wind halo: brighter with a faster wind, violet with southward Bz.
  setWind(brightness, tension) {
    this.uWind.value = brightness;
    this.uTension.value = tension;
  }

  setSun(sub) { this.sun.set(...toXYZ(sub.lat, sub.lon, 1)).normalize(); }

  sunVec() { return [this.sun.x, this.sun.y, this.sun.z]; }

  setQuakes(list) {
    if (this.quakePoints) { this.scene.remove(this.quakePoints); this.quakePoints.geometry.dispose(); }
    const pos = [], t = [], m = [], d = [];
    for (const q of list) { pos.push(...toXYZ(q.lat, q.lon, 1.004)); t.push((q.t - this.base) / 1000); m.push(q.mag); d.push(q.depth); }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new Float32BufferAttribute(t, 1));
    g.setAttribute('aMag', new Float32BufferAttribute(m, 1));
    g.setAttribute('aDepth', new Float32BufferAttribute(d, 1));
    this.quakePoints = new Points(g, this.quakeMat);
    this.scene.add(this.quakePoints);
  }

  // A ring on the sphere centred on (lat, lon). speed in rad/s along the surface.
  addRing({ lat, lon, startMs, speed, maxAngle, color, opacity = 0.9, width }) {
    if (this.rings.length > 40) { const old = this.rings.shift(); this.scene.remove(old.mesh); old.mesh.material.dispose(); }
    const n = new Vector3(...toXYZ(lat, lon, 1)).normalize();
    const ref = Math.abs(n.y) > 0.95 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const u = new Vector3().crossVectors(ref, n).normalize();
    const v = new Vector3().crossVectors(n, u).normalize();
    const mat = new ShaderMaterial({
      uniforms: { uN: { value: n }, uU: { value: u }, uV: { value: v }, uAlpha: { value: 0 }, uWidth: { value: width || 0.004 },
        uColor: { value: new Color(...color) }, uOpacity: { value: 0 } },
      vertexShader: RING_V, fragmentShader: RING_F, ...additive,
    });
    const mesh = new Mesh(this.ringGeo, mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.rings.push({ mesh, startMs, speed, maxAngle, opacity, autoWidth: !width });
  }

  // OVATION cells: flat [lon, lat, probability%, ...]
  setAurora(cells) {
    if (this.auroraPoints) { this.scene.remove(this.auroraPoints); this.auroraPoints.geometry.dispose(); this.auroraPoints = null; }
    if (!cells || !cells.length) return;
    const pos = [], v = [], seed = [];
    for (let k = 0; k < cells.length; k += 3) {
      pos.push(...toXYZ(cells[k + 1], cells[k], 1.012));
      v.push(Math.min(1, cells[k + 2] / 60));
      seed.push(((cells[k] * 7 + cells[k + 1] * 13) % 97) / 97);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aV', new Float32BufferAttribute(v, 1));
    g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
    this.auroraPoints = new Points(g, this.auroraMat);
    this.scene.add(this.auroraPoints);
  }

  // A spark in the atmosphere for a Wikipedia edit; position comes from a hash, not a place.
  spark(hash, nowMs) {
    const k = this.sparkNext++ % 96;
    const lat = (hash % 1400) / 10 - 70, lon = ((hash >>> 11) % 3600) / 10 - 180;
    this.sparkGeo.attributes.position.setXYZ(k, ...toXYZ(lat, lon, 1.07));
    this.sparkGeo.attributes.aT.setX(k, (nowMs - this.base) / 1000);
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.sparkGeo.attributes.aT.needsUpdate = true;
  }

  pulse() { this.uPulse.value = 1; }

  setIss(state, track) {
    if (!state) { this.issPoint.visible = false; this.track.visible = false; return; }
    const p = toXYZ(state.lat, state.lon, 1 + state.alt / 6371);
    this.issPoint.geometry.attributes.position.setXYZ(0, ...p);
    this.issPoint.geometry.attributes.position.needsUpdate = true;
    this.issPoint.geometry.computeBoundingSphere();
    this.issColor.value.setRGB(...(state.sunlit ? [0.85, 0.97, 1.0] : [0.32, 0.42, 0.68]));
    this.issSize.value = state.sunlit ? 16 : 10;
    this.issPoint.visible = true;
    if (track) {
      const a = this.track.geometry.attributes.position;
      track.forEach((s, i) => a.setXYZ(i, ...toXYZ(s.lat, s.lon, 1 + s.alt / 6371)));
      a.needsUpdate = true;
      this.track.geometry.computeBoundingSphere();
      this.track.visible = true;
    }
  }

  setMoon(m) {
    this.moon.position.set(...toXYZ(m.lat, m.lon, 2.35));
    this.moonPlaced = true;
    this.moon.visible = this.moonShown !== false;
  }

  // Phones show the Moon in the status line above the headline instead of beside the globe.
  showMoon(on) {
    this.moonShown = on;
    this.moon.visible = on && !!this.moonPlaced;
  }

  // Stereo pan and level for a point on Earth, from the current camera.
  spatial(lat, lon) {
    const p = new Vector3(...toXYZ(lat, lon, 1));
    const toCam = this.camera.position.clone().sub(p).normalize();
    const facing = p.dot(toCam);
    const s = p.clone().project(this.camera);
    return { pan: Math.max(-1, Math.min(1, s.x)) * 0.8, gain: 0.4 + 0.6 * smooth(-0.25, 0.35, facing) };
  }

  // animMs drives flicker and shimmer; the Day of Earth player passes wall-clock time
  // there while nowMs runs 480× faster through the replayed day.
  frame(nowMs, dt, animMs = nowMs) {
    this.uNow.value = (nowMs - this.base) / 1000;
    this.uTime.value = this.reduced ? 0 : (animMs % 3600000) / 1000;
    this.uPulse.value *= Math.exp(-dt / 3);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      const a = (nowMs - r.startMs) / 1000 * r.speed;
      if (a > r.maxAngle) { this.scene.remove(r.mesh); r.mesh.material.dispose(); this.rings.splice(i, 1); continue; }
      const u = r.mesh.material.uniforms;
      u.uAlpha.value = Math.max(a, 0);
      if (r.autoWidth) u.uWidth.value = Math.max(0.0025, Math.min(0.012, a * 0.18));
      u.uOpacity.value = a < 0 ? 0 : r.opacity * Math.pow(1 - a / r.maxAngle, 1.3);
    }
    syncRendererToCanvas(this);
    this.controls.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
}
