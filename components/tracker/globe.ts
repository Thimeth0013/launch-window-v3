import * as THREE from 'three';
import type { Trajectory, TrajPoint } from '@/app/lib/launch/trajectory';
import {
  eciAt,
  earthRotation,
  orbitPath,
  groundTrack,
  groundTrackHalfSpanMin,
  sunDirection,
  type Orbiter,
  type Vec3,
} from '@/app/lib/satellites/orbit';
import type { SimClock } from './simClock';
import type { ConstellationSat } from './constellation';

/* ─── Frames ──────────────────────────────────────────────────────────────
 * Scene axes: x = X, y = Z (north), z = -Y, in units of 500 km.
 * - Satellites and their orbit rings are inertial (ECI) and live at the scene
 *   root, so an orbit draws as a closed ring.
 * - Anything tied to the ground (texture, ground track, launch trajectory,
 *   observer, "above" snapshot) lives in `earthFrame`, which is rotated by
 *   Earth's real rotation angle (GMST) for the simulated time. Rotating only
 *   the Earth mesh would slide the texture out from under them.
 * ───────────────────────────────────────────────────────────────────────── */

export const SCENE_SCALE = 1 / 500;
const EARTH_RADIUS_KM = 6371;
const EARTH_R = EARTH_RADIUS_KM * SCENE_SCALE;

const SAT_COLOURS = [0x18bbf7, 0x5a7fa0, 0x8ca6be, 0x2d6b8a];
const ORANGE = 0xff6b35;

const EARTH_DAY_TEX =
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_atmos_2048.jpg';
const EARTH_NIGHT_TEX =
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_lights_2048.png';
const EARTH_SPEC_TEX =
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_specular_2048.jpg';
const EARTH_BUMP_TEX =
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_normal_2048.jpg';

/** ECI/ECEF kilometres → scene coordinates. */
function kmToScene(v: Vec3, out = new THREE.Vector3()) {
  return out.set(v.x * SCENE_SCALE, v.z * SCENE_SCALE, -v.y * SCENE_SCALE);
}

/** Geodetic (spherical Earth) → Earth-fixed scene coordinates. */
function geoToScene(p: { lat: number; lon: number; altKm: number }, out = new THREE.Vector3()) {
  // Lift ground-level points a few km so lines don't z-fight with the globe.
  const r = (EARTH_RADIUS_KM + Math.max(p.altKm, 8)) * SCENE_SCALE;
  const la = (p.lat * Math.PI) / 180;
  const lo = (p.lon * Math.PI) / 180;
  return out.set(r * Math.cos(la) * Math.cos(lo), r * Math.sin(la), -r * Math.cos(la) * Math.sin(lo));
}

/* ─── Builders ───────────────────────────────────────────────────────────── */

function buildStarField(count: number): THREE.Points {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 800 + Math.random() * 400;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.6, sizeAttenuation: true }));
}

function buildAtmosphere(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.025, 64, 64),
    new THREE.MeshBasicMaterial({ color: 0x0088ff, side: THREE.BackSide, transparent: true, opacity: 0.12, depthWrite: false })
  );
}

function buildSatMesh(colour: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.7, 0.7),
    new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.35, metalness: 0.9, roughness: 0.4 })
  );
}

function lineFrom(points: THREE.Vector3[], colour: number, opacity: number): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity }));
}

/**
 * Screen-sized icon (constant pixel size). Depth testing would clip a flat
 * sprite against the globe near the horizon, so it's off; the frame loop hides
 * icons on the far side with a horizon test instead.
 */
function buildIcon(draw: (ctx: CanvasRenderingContext2D, size: number) => void, scale: number): THREE.Sprite {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, sizeAttenuation: false, transparent: true, depthTest: false }));
  sprite.scale.setScalar(scale);
  return sprite;
}

function drawRing(colour: string) {
  return (ctx: CanvasRenderingContext2D, size: number) => {
    const c = size / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath(); ctx.arc(c, c, size * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = size * 0.12;
    ctx.beginPath(); ctx.arc(c, c, size * 0.32, 0, Math.PI * 2); ctx.stroke();
  };
}

/** Person-pin for the viewer's location. */
function drawObserver(ctx: CanvasRenderingContext2D, size: number) {
  const c = size / 2;
  ctx.fillStyle = 'rgba(24,187,247,0.25)';
  ctx.beginPath(); ctx.arc(c, c, size * 0.46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#18BBF7';
  ctx.beginPath(); ctx.arc(c, c, size * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = size * 0.06;
  ctx.stroke();
}

function drawRocket(ctx: CanvasRenderingContext2D, size: number) {
  const c = size / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.beginPath(); ctx.arc(c, c, size * 0.46, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#FF6B35';
  ctx.lineWidth = size * 0.06;
  ctx.beginPath(); ctx.arc(c, c, size * 0.43, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#FFFFFF';
  const w = size * 0.11;
  const h = size * 0.42;
  ctx.beginPath();
  ctx.moveTo(0, -h / 2 - w * 1.1);
  ctx.lineTo(w / 2, -h / 2);
  ctx.lineTo(w / 2, h / 2);
  ctx.lineTo(w * 1.1, h / 2 + w * 0.9);
  ctx.lineTo(-w * 1.1, h / 2 + w * 0.9);
  ctx.lineTo(-w / 2, h / 2);
  ctx.lineTo(-w / 2, -h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FF6B35';
  ctx.beginPath();
  ctx.moveTo(-w / 3, h / 2 + w * 0.9);
  ctx.lineTo(w / 3, h / 2 + w * 0.9);
  ctx.lineTo(0, h / 2 + w * 2.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/* ─── Launch trajectory helpers ──────────────────────────────────────────── */

function indexAt(points: TrajPoint[], tSec: number): number {
  if (!points.length || tSec < points[0].t) return -1;
  let lo = 0;
  let hi = points.length - 1;
  if (tSec >= points[hi].t) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= tSec) lo = mid;
    else hi = mid;
  }
  return lo;
}

function trajectoryAt(points: TrajPoint[], tSec: number): TrajPoint | null {
  if (!points.length) return null;
  if (tSec <= points[0].t) return points[0];
  const last = points[points.length - 1];
  if (tSec >= last.t) return last;
  const lo = indexAt(points, tSec);
  const a = points[lo];
  const b = points[lo + 1];
  const u = (tSec - a.t) / (b.t - a.t);
  let dLon = b.lon - a.lon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  return { t: tSec, lat: a.lat + (b.lat - a.lat) * u, lon: a.lon + dLon * u, altKm: a.altKm + (b.altKm - a.altKm) * u };
}

export function formatMet(sec: number): string {
  const sign = sec < 0 ? 'T-' : 'T+';
  const abs = Math.abs(Math.floor(sec));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return `${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* ─── Globe ──────────────────────────────────────────────────────────────── */

export type PickHit =
  | { kind: 'sat'; id: string }
  | { kind: 'constellation'; sat: ConstellationSat };

export interface GlobeOptions {
  trajectory: Trajectory | null;
  clock: SimClock;
  /** Mouse hover over a satellite or constellation dot (screen px), or null. */
  onHover: (hit: { name: string; x: number; y: number } | null) => void;
  /** Tap/click on a satellite or constellation dot, or null for empty space. */
  onPick: (hit: PickHit | null) => void;
  /** The viewer started dragging the camera (cancels follow mode). */
  onUserRotate: () => void;
  /** Elements to write the launch's mission elapsed time into each frame. */
  metElements?: () => (HTMLElement | null)[];
}

interface SatViz {
  orbiter: Orbiter;
  mesh: THREE.Mesh;
  colour: number;
  orbit: THREE.Line | null;
  orbitBuiltAt: number;
  visible: boolean;
  pos: THREE.Vector3;
  hasPos: boolean;
}

type Controls = {
  update: () => void;
  dispose: () => void;
  enabled: boolean;
  addEventListener: (type: 'start', fn: () => void) => void;
};

const ORBIT_REBUILD_MS = 6 * 60 * 60 * 1000; // inertial orbits precess slowly
const HOVER_EVERY_MS = 50;

interface ConstellationLayer {
  id: string;
  sats: ConstellationSat[];
  /** 1 = hidden by the layer's sub-filter; null = all shown. */
  mask: Uint8Array | null;
  points: THREE.Points;
  /** Scene-space positions, written every frame. */
  attr: Float32Array;
  worker: Worker;
  ready: boolean;
  busy: boolean;
  lastRequest: number;
  /** Latest worker answer: ECI km and km/s at simulated time `t`. */
  base: { t: number; pos: Float32Array; vel: Float32Array } | null;
}
const TRACK_REBUILD_MS = 60 * 1000;

export class Globe {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private earthFrame = new THREE.Group();
  private earthGeo: THREE.SphereGeometry;
  private earthMat: THREE.MeshPhongMaterial;
  private sun: THREE.DirectionalLight;
  private controls: Controls | null = null;
  private disposed = false;
  private frameId = 0;
  private introStart = performance.now();
  private camStart: THREE.Vector3;
  private camEnd: THREE.Vector3;

  private sats = new Map<string, SatViz>();
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private follow = false;
  private fly: { from: THREE.Vector3; start: number } | null = null;

  private groundTrack: THREE.Line | null = null;
  private trackBuiltAt = 0;
  private observerIcon: THREE.Sprite | null = null;
  private abovePoints: THREE.Points | null = null;
  /** Satellite layers (Starlink, GPS…), drawn in the order they were turned on. */
  private layers = new Map<string, ConstellationLayer>();

  private trajObjects: THREE.Object3D[] = [];
  private trajIcons: THREE.Sprite[] = [];
  private flightPath: TrajPoint[] = [];
  private groundPts: THREE.Vector3[] = [];
  private flownGeo: THREE.BufferGeometry | null = null;
  private futureGeo: THREE.BufferGeometry | null = null;
  private headSlot = -1;
  private rocket: THREE.Sprite | null = null;

  private pointerDown: { x: number; y: number; t: number } | null = null;
  /** Latest mouse position not yet hover-tested (picked once per frame, not per event). */
  private pendingHover: { x: number; y: number } | null = null;
  private lastFrameAt = 0;
  private lastHoverAt = 0;
  private pickMatrix = new THREE.Matrix4();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(private container: HTMLElement, private opts: GlobeOptions) {
    const { trajectory } = opts;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    // Capped at 1.5×: on 2×/3× screens that's ~44% fewer pixels to shade for a
    // barely visible difference on a moving globe.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x020810);
    this.camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 5000);

    // Lights — strong ambient keeps the whole globe readable; the directional
    // light sits at the real Sun direction for a hint of day/night shading.
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.8));
    this.sun = new THREE.DirectionalLight(0xfff5e0, 1.8);
    this.scene.add(this.sun);
    const rim = new THREE.DirectionalLight(0x8ab4d4, 0.5);
    rim.position.set(-200, -80, -150);
    this.scene.add(rim);

    this.scene.add(buildStarField(4000));

    this.earthGeo = new THREE.SphereGeometry(EARTH_R, 64, 64);
    this.earthMat = new THREE.MeshPhongMaterial({ color: 0x1a4a7a, specular: 0x224488, shininess: 20 });
    this.earthFrame.add(new THREE.Mesh(this.earthGeo, this.earthMat));
    this.scene.add(this.earthFrame);
    this.scene.add(buildAtmosphere());
    this.loadTextures(!!trajectory);

    // Camera intro: ease back from a surface close-up. Trajectory mode aims at
    // the pad (rotated into place for the current time) and ends closer.
    const gmst = earthRotation(opts.clock.now());
    this.earthFrame.rotation.y = gmst;
    const camDir = trajectory
      ? geoToScene({ lat: trajectory.pad.lat, lon: trajectory.pad.lon, altKm: 0 })
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), gmst)
          .normalize()
          .add(new THREE.Vector3(0, 0.15, 0))
          .normalize()
      : new THREE.Vector3(0, 0, 1);
    this.camStart = camDir.clone().multiplyScalar(EARTH_R * 1.35);
    this.camEnd = trajectory ? camDir.clone().multiplyScalar(60) : new THREE.Vector3(0, 50, 100);
    this.camera.position.copy(this.camStart);
    this.camera.lookAt(0, 0, 0);

    if (trajectory) this.buildTrajectory(trajectory);

    import('three/examples/jsm/controls/OrbitControls.js').then(({ OrbitControls }) => {
      if (this.disposed) return;
      const c = new OrbitControls(this.camera, this.renderer.domElement);
      c.enableDamping = true;
      c.dampingFactor = 0.06;
      c.minDistance = 18;
      c.maxDistance = 1600;
      // No camera auto-rotate: the only motion is the Earth turning at its
      // real speed (and the satellites). Drag to look around; speed time up
      // in the Time window to watch it spin.
      c.addEventListener('start', () => {
        this.fly = null;
        if (this.follow) this.opts.onUserRotate();
      });
      this.controls = c as unknown as Controls;
    });

    window.addEventListener('resize', this.onResize);
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.style.touchAction = 'none';

    this.animate();
  }

  /* ── Public API ───────────────────────────────────────────────────── */

  setOrbiters(orbiters: Orbiter[]) {
    const next = new Set(orbiters.map((o) => o.sat.id));
    for (const [id, viz] of this.sats) {
      if (!next.has(id)) {
        this.disposeSat(viz);
        this.sats.delete(id);
      }
    }
    orbiters.forEach((orbiter, i) => {
      if (this.sats.has(orbiter.sat.id)) return;
      const colour = SAT_COLOURS[i % SAT_COLOURS.length];
      const mesh = buildSatMesh(colour);
      mesh.scale.setScalar(this.baseScale(orbiter));
      this.scene.add(mesh);
      this.sats.set(orbiter.sat.id, {
        orbiter, mesh, colour, orbit: null, orbitBuiltAt: 0, visible: true, pos: new THREE.Vector3(), hasPos: false,
      });
    });
    this.applyStyles();
  }

  setVisibleIds(ids: Set<string> | null) {
    for (const [id, viz] of this.sats) viz.visible = !ids || ids.has(id) || id === this.selectedId;
    this.applyStyles();
  }

  setSelected(id: string | null) {
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.clearGroundTrack();
    if (id) {
      this.fly = { from: this.camera.position.clone(), start: performance.now() };
      this.introStart = -Infinity; // the fly replaces the intro; running both makes the camera jump
    }
    this.applyStyles();
  }

  setFollow(on: boolean) {
    this.follow = on;
  }

  setObserver(obs: { lat: number; lng: number } | null) {
    if (this.observerIcon) {
      this.earthFrame.remove(this.observerIcon);
      this.observerIcon.material.map?.dispose();
      this.observerIcon.material.dispose();
      this.observerIcon = null;
    }
    if (!obs) return;
    this.observerIcon = buildIcon(drawObserver, 0.03);
    this.observerIcon.renderOrder = 3;
    geoToScene({ lat: obs.lat, lon: obs.lng, altKm: 20 }, this.observerIcon.position);
    this.earthFrame.add(this.observerIcon);
  }

  /** Snapshot of N2YO's "above" results (Earth-fixed lat/lng/alt). */
  setAbove(points: { lat: number; lng: number; altKm: number }[]) {
    if (this.abovePoints) {
      this.earthFrame.remove(this.abovePoints);
      this.abovePoints.geometry.dispose();
      (this.abovePoints.material as THREE.Material).dispose();
      this.abovePoints = null;
    }
    if (!points.length) return;
    const arr = new Float32Array(points.length * 3);
    points.forEach((p, i) => geoToScene({ lat: p.lat, lon: p.lng, altKm: p.altKm }, this.tmp).toArray(arr, i * 3));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.abovePoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: ORANGE, size: 4, sizeAttenuation: false, transparent: true, opacity: 0.9 })
    );
    this.earthFrame.add(this.abovePoints);
  }

  /**
   * Draw a satellite layer as dots in `colour` (null removes it). Positions
   * come from the layer's worker a few times a second; in between each dot
   * moves along its velocity, so motion stays smooth even at high playback rates.
   */
  setLayer(id: string, sats: ConstellationSat[] | null, colour = '#dfe7ef') {
    const old = this.layers.get(id);
    if (old) {
      old.worker.terminate();
      this.scene.remove(old.points);
      old.points.geometry.dispose();
      (old.points.material as THREE.Material).dispose();
      this.layers.delete(id);
    }
    if (!sats?.length) return;

    const attr = new Float32Array(sats.length * 3); // all at the origin (hidden inside Earth) until the first answer
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(attr, 3).setUsage(THREE.DynamicDrawUsage));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: new THREE.Color(colour), size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0.85 })
    );
    points.frustumCulled = false; // positions change every frame; skip bounding-sphere upkeep
    this.scene.add(points);

    const worker = new Worker(new URL('./constellation.worker.ts', import.meta.url), { type: 'module' });
    const layer: ConstellationLayer = { id, sats, mask: null, points, attr, worker, ready: false, busy: false, lastRequest: 0, base: null };
    worker.onmessage = (e: MessageEvent) => {
      if (this.layers.get(id) !== layer) return;
      if (e.data.type === 'ready') layer.ready = true;
      if (e.data.type === 'positions') {
        layer.base = { t: e.data.t, pos: e.data.pos, vel: e.data.vel };
        layer.busy = false;
      }
    };
    worker.postMessage({ type: 'init', omms: sats.map((s) => s.omm) });
    this.layers.set(id, layer);
  }

  /**
   * Hide the layer's satellites whose CelesTrak group is in `hidden` (the
   * ledger's sub-filter). The worker keeps propagating all of them; hidden
   * dots are just parked inside the Earth, so switching back is instant.
   */
  setLayerFilter(id: string, hidden: ReadonlySet<string> | null) {
    const layer = this.layers.get(id);
    if (!layer) return;
    if (!hidden?.size) {
      layer.mask = null;
      return;
    }
    const mask = new Uint8Array(layer.sats.length);
    layer.sats.forEach((s, i) => {
      if (hidden.has(s.group)) mask[i] = 1;
    });
    layer.mask = mask;
  }

  dispose() {
    this.disposed = true;
    for (const id of [...this.layers.keys()]) this.setLayer(id, null);
    cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.onResize);
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls?.dispose();
    this.sats.forEach((v) => this.disposeSat(v));
    this.clearGroundTrack();
    this.setObserver(null);
    this.setAbove([]);
    this.trajObjects.forEach((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
      mat?.map?.dispose();
      mat?.dispose();
    });
    this.earthGeo.dispose();
    this.earthMat.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) this.container.removeChild(el);
  }

  /* ── Internals ────────────────────────────────────────────────────── */

  private loadTextures(night: boolean) {
    const loader = new THREE.TextureLoader();
    // Trajectory mode uses NASA's night lights so the ground track stands out.
    loader.loadAsync(night ? EARTH_NIGHT_TEX : EARTH_DAY_TEX).then((tex) => {
      if (this.disposed) return tex.dispose();
      tex.colorSpace = THREE.SRGBColorSpace;
      this.earthMat.map = tex;
      if (night) this.earthMat.color.set(0xffffff);
      this.earthMat.needsUpdate = true;
    }).catch(() => {});
    loader.loadAsync(EARTH_BUMP_TEX).then((tex) => {
      if (this.disposed) return tex.dispose();
      this.earthMat.bumpMap = tex;
      this.earthMat.bumpScale = 0.05;
      this.earthMat.needsUpdate = true;
    }).catch(() => {});
    loader.loadAsync(EARTH_SPEC_TEX).then((tex) => {
      if (this.disposed) return tex.dispose();
      this.earthMat.specularMap = tex;
      this.earthMat.needsUpdate = true;
    }).catch(() => {});
  }

  private applyStyles() {
    for (const [id, viz] of this.sats) {
      const selected = id === this.selectedId;
      const hovered = id === this.hoveredId;
      const mat = viz.mesh.material as THREE.MeshStandardMaterial;
      const colour = selected ? ORANGE : viz.colour;
      mat.color.setHex(colour);
      mat.emissive.setHex(colour);
      mat.emissiveIntensity = selected ? 0.8 : hovered ? 0.6 : 0.35;
      viz.mesh.scale.setScalar(this.baseScale(viz.orbiter) * (selected ? 1.8 : hovered ? 1.3 : 1));
      viz.mesh.visible = viz.visible && viz.hasPos;
      if (viz.orbit) {
        const lm = viz.orbit.material as THREE.LineBasicMaterial;
        lm.color.setHex(selected ? ORANGE : viz.colour);
        lm.opacity = selected ? 0.95 : hovered ? 0.55 : this.selectedId ? 0.08 : 0.2;
        // No ring before the object exists (a launch replayed from T-0).
        viz.orbit.visible = viz.visible && viz.hasPos;
      }
    }
  }

  /**
   * Trajectory mode shrinks the background satellites. The launch's own
   * objects stay larger, but not full size: fresh off a rideshare or Starlink
   * deploy they fly in a tight train and would pile up in front of the camera.
   */
  private baseScale(orbiter: Orbiter) {
    if (!this.opts.trajectory) return 1;
    return orbiter.sat.category === 'launch' ? 0.5 : 0.35;
  }

  private disposeSat(viz: SatViz) {
    this.scene.remove(viz.mesh);
    viz.mesh.geometry.dispose();
    (viz.mesh.material as THREE.Material).dispose();
    if (viz.orbit) {
      this.scene.remove(viz.orbit);
      viz.orbit.geometry.dispose();
      (viz.orbit.material as THREE.Material).dispose();
    }
  }

  private clearGroundTrack() {
    if (!this.groundTrack) return;
    this.earthFrame.remove(this.groundTrack);
    this.groundTrack.geometry.dispose();
    (this.groundTrack.material as THREE.Material).dispose();
    this.groundTrack = null;
  }

  private rebuildOrbit(viz: SatViz, now: Date) {
    if (viz.orbit) {
      this.scene.remove(viz.orbit);
      viz.orbit.geometry.dispose();
      (viz.orbit.material as THREE.Material).dispose();
      viz.orbit = null;
    }
    const pts = orbitPath(viz.orbiter, now).map((p) => kmToScene(p));
    if (pts.length > 1) {
      viz.orbit = lineFrom(pts, viz.colour, 0.2);
      this.scene.add(viz.orbit);
    }
    viz.orbitBuiltAt = now.getTime();
  }

  private rebuildGroundTrack(viz: SatViz, now: Date) {
    this.clearGroundTrack();
    // A full orbit around now, capped so slow (GEO/HEO) orbits stay readable.
    const half = groundTrackHalfSpanMin(viz.orbiter);
    const pts = groundTrack(viz.orbiter, now, -half, half, 360).map((p) => geoToScene({ lat: p.lat, lon: p.lon, altKm: 0 }));
    if (pts.length > 1) {
      // Dashed, so it reads as a different thing from the (solid) orbit line —
      // the detail panel's legend shows both.
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({ color: ORANGE, dashSize: 0.3, gapSize: 0.2, transparent: true, opacity: 0.8 })
      );
      line.computeLineDistances();
      this.groundTrack = line;
      this.earthFrame.add(this.groundTrack);
    }
    this.trackBuiltAt = now.getTime();
  }

  private buildTrajectory(trajectory: Trajectory) {
    const add = (o: THREE.Object3D | null) => {
      if (!o) return;
      this.earthFrame.add(o);
      this.trajObjects.push(o);
    };
    this.flightPath = [...trajectory.ascent, ...trajectory.orbit, ...(trajectory.cruise ?? [])];
    this.groundPts = this.flightPath.map((pt) => geoToScene({ ...pt, altKm: 0 }));
    if (this.groundPts.length < 2) return;

    // Flown: the path points plus one spare vertex for the live head.
    const flownPos = new Float32Array((this.groundPts.length + 1) * 3);
    this.groundPts.forEach((v, i) => flownPos.set([v.x, v.y, v.z], i * 3));
    this.flownGeo = new THREE.BufferGeometry();
    this.flownGeo.setAttribute('position', new THREE.BufferAttribute(flownPos, 3));
    this.flownGeo.setDrawRange(0, 0);
    add(new THREE.Line(this.flownGeo, new THREE.LineBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.95 })));

    this.futureGeo = new THREE.BufferGeometry().setFromPoints(this.groundPts);
    const future = new THREE.Line(
      this.futureGeo,
      new THREE.LineDashedMaterial({ color: 0x9aa4b2, dashSize: 0.3, gapSize: 0.22, transparent: true, opacity: 0.6 })
    );
    future.computeLineDistances();
    add(future);

    for (const b of trajectory.boosters) {
      add(lineFrom(b.points.map((pt) => geoToScene({ ...pt, altKm: 0 })), 0xffffff, 0.8));
      const ring = buildIcon(drawRing('#FFFFFF'), 0.022);
      geoToScene({ lat: b.landing.lat, lon: b.landing.lon, altKm: 30 }, ring.position);
      add(ring);
      this.trajIcons.push(ring);
    }

    const pad = buildIcon(drawRing('#FFFFFF'), 0.03);
    geoToScene({ lat: trajectory.pad.lat, lon: trajectory.pad.lon, altKm: 30 }, pad.position);
    add(pad);
    this.trajIcons.push(pad);

    this.rocket = buildIcon(drawRocket, 0.075);
    this.rocket.renderOrder = 2;
    add(this.rocket);
    this.trajIcons.push(this.rocket);
  }

  private updateTrajectory(nowMs: number) {
    const { trajectory } = this.opts;
    if (!trajectory || !this.rocket || !this.flownGeo || !this.futureGeo) return;
    const met = (nowMs - new Date(trajectory.t0).getTime()) / 1000;
    const here = trajectoryAt(this.flightPath, met);
    const k = indexAt(this.flightPath, met);
    const flownAttr = this.flownGeo.getAttribute('position') as THREE.BufferAttribute;

    // Put back the path point the head vertex borrowed last frame.
    if (this.headSlot >= 0 && this.headSlot < this.groundPts.length) {
      const v = this.groundPts[this.headSlot];
      flownAttr.setXYZ(this.headSlot, v.x, v.y, v.z);
    }
    if (k >= 0 && here) {
      const head = geoToScene({ ...here, altKm: 0 }, this.tmp);
      this.headSlot = k + 1;
      flownAttr.setXYZ(this.headSlot, head.x, head.y, head.z);
      this.flownGeo.setDrawRange(0, k + 2);
    } else {
      this.headSlot = -1;
      this.flownGeo.setDrawRange(0, 0);
    }
    flownAttr.needsUpdate = true;
    const start = Math.max(k, 0);
    this.futureGeo.setDrawRange(start, this.groundPts.length - start);
    if (here) geoToScene({ ...here, altKm: 40 }, this.rocket.position);
    // Past the end of the modelled path there's no position to show: in
    // 'tracked' mode the real objects have taken over, otherwise it's unknown.
    const last = this.flightPath[this.flightPath.length - 1];
    this.rocket.userData.hidden = !!last && met > last.t;

    const text = formatMet(met);
    for (const el of this.opts.metElements?.() ?? []) if (el) el.textContent = text;
  }

  private updateLayers(nowMs: number) {
    for (const layer of this.layers.values()) this.updateLayer(layer, nowMs);
  }

  private updateLayer(layer: ConstellationLayer, nowMs: number) {
    if (!layer.ready) return;

    // Ask for fresh positions: ~1/s at live speed, ~5/s when the clock runs
    // fast, and straight away after a big jump (scrubbing).
    const sincePerf = performance.now() - layer.lastRequest;
    const interval = this.opts.clock.rate === 1 ? 1000 : 200;
    const jumped = layer.base && Math.abs(nowMs - layer.base.t) > 120_000;
    if (!layer.busy && (!layer.base || sincePerf > interval || jumped)) {
      layer.busy = true;
      layer.lastRequest = performance.now();
      layer.worker.postMessage({ type: 'propagate', t: nowMs });
    }

    const base = layer.base;
    if (!base) return;
    const dt = (nowMs - base.t) / 1000;
    const { pos, vel } = base;
    const { mask } = layer;
    const out = layer.attr;
    for (let j = 0, i = 0; j < out.length; j += 3, i++) {
      const x = pos[j];
      if (Number.isNaN(x) || (mask && mask[i])) {
        out[j] = out[j + 1] = out[j + 2] = 0; // inside the globe, so never drawn
        continue;
      }
      // ECI km → scene: (x, z, −y) / 500
      out[j] = (x + vel[j] * dt) * SCENE_SCALE;
      out[j + 1] = (pos[j + 2] + vel[j + 2] * dt) * SCENE_SCALE;
      out[j + 2] = -(pos[j + 1] + vel[j + 1] * dt) * SCENE_SCALE;
    }
    (layer.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Hide Earth-fixed icons on the far side of the globe. */
  private horizonTest(icons: (THREE.Sprite | null)[]) {
    const camDist = this.camera.position.length();
    const horizon = EARTH_R / camDist;
    for (const icon of icons) {
      if (!icon) continue;
      icon.getWorldPosition(this.tmp);
      icon.visible = !icon.userData.hidden && this.tmp.normalize().dot(this.camera.position) / camDist > horizon;
    }
  }

  /** True when the globe sits between the camera and `p`. */
  private occluded(p: THREE.Vector3): boolean {
    const o = this.camera.position;
    const d = this.tmp2.copy(p).sub(o);
    const len = d.length();
    d.divideScalar(len);
    const b = o.dot(d);
    const c = o.lengthSq() - EARTH_R * EARTH_R;
    const disc = b * b - c;
    if (disc < 0) return false;
    const t = -b - Math.sqrt(disc);
    return t > 0 && t < len;
  }

  /** Screen distance from a scene point to the pointer, or Infinity if hidden/behind. */
  private screenDistance(p: THREE.Vector3, rect: DOMRect, clientX: number, clientY: number): number {
    const v = this.tmp.copy(p).project(this.camera);
    if (v.z > 1) return Infinity;
    const sx = rect.left + ((v.x + 1) / 2) * rect.width;
    const sy = rect.top + ((1 - v.y) / 2) * rect.height;
    return Math.hypot(sx - clientX, sy - clientY);
  }

  /**
   * Nearest thing under the pointer within `radiusPx`: a tracked satellite
   * first, otherwise the nearest dot in any layer.
   */
  private pickAt(clientX: number, clientY: number, radiusPx: number): PickHit | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    let bestId: string | null = null;
    let bestD = radiusPx;
    for (const [id, viz] of this.sats) {
      if (!viz.mesh.visible || this.occluded(viz.pos)) continue;
      const d = this.screenDistance(viz.pos, rect, clientX, clientY);
      if (d < bestD) {
        bestD = d;
        bestId = id;
      }
    }
    if (bestId) return { kind: 'sat', id: bestId };

    // Layer dots: up to ~15,000 with Starlink on, so project them inline with
    // one combined view-projection matrix (no per-dot Vector3 work), reject on
    // x before computing y, and only run the occlusion test on a new best.
    const m = this.pickMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    const halfW = rect.width / 2;
    const halfH = rect.height / 2;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const p = new THREE.Vector3();
    let best: ConstellationSat | null = null;
    let best2 = Math.min(radiusPx, 12) ** 2;
    for (const layer of this.layers.values()) {
      if (!layer.base) continue;
      const a = layer.attr;
      for (let i = 0; i < layer.sats.length; i++) {
        const j = i * 3;
        const x = a[j];
        const y = a[j + 1];
        const z = a[j + 2];
        if (x === 0 && y === 0 && z === 0) continue; // parked: not propagated, or filtered out
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w <= 0) continue; // behind the camera
        const dx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * halfW - px;
        if (dx * dx >= best2) continue;
        const dy = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * halfH - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < best2 && !this.occluded(p.set(x, y, z))) {
          best2 = d2;
          best = layer.sats[i];
        }
      }
    }
    return best ? { kind: 'constellation', sat: best } : null;
  }

  private hitName(hit: PickHit): string {
    return hit.kind === 'sat' ? this.sats.get(hit.id)?.orbiter.sat.name ?? hit.id : hit.sat.name;
  }

  // Hover-testing projects every dot on screen, and a mouse fires 60–120 moves
  // a second — so a move only records the position, and the frame loop tests
  // the latest one, at most every HOVER_EVERY_MS (a tooltip lag nobody sees).
  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) {
      this.pendingHover = null;
      return;
    }
    this.pendingHover = { x: e.clientX, y: e.clientY };
  };

  private updateHover() {
    const at = this.pendingHover;
    if (!at) return;
    const t = performance.now();
    if (t - this.lastHoverAt < HOVER_EVERY_MS) return; // keep it pending for a later frame
    this.lastHoverAt = t;
    this.pendingHover = null;
    const hit = this.pickAt(at.x, at.y, 16);
    const id = hit?.kind === 'sat' ? hit.id : null;
    if (id !== this.hoveredId) {
      this.hoveredId = id;
      this.applyStyles();
    }
    this.renderer.domElement.style.cursor = hit ? 'pointer' : '';
    this.opts.onHover(hit ? { name: this.hitName(hit), x: at.x, y: at.y } : null);
  }

  private onPointerLeave = () => {
    this.pendingHover = null;
    if (this.hoveredId) {
      this.hoveredId = null;
      this.applyStyles();
    }
    this.opts.onHover(null);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  // A tap is a short press that barely moved — anything else is a drag.
  private onPointerUp = (e: PointerEvent) => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 500) return;
    this.opts.onPick(this.pickAt(e.clientX, e.clientY, e.pointerType === 'mouse' ? 16 : 30));
  };

  private onResize = () => {
    this.camera.aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
  };

  private animate = () => {
    this.frameId = requestAnimationFrame(this.animate);
    // At most ~60 fps: on 120/144 Hz screens, drawing every refresh doubles
    // the work for no visible difference (the 2 ms slack absorbs timer jitter).
    const frameStart = performance.now();
    if (frameStart - this.lastFrameAt < 1000 / 60 - 2) return;
    this.lastFrameAt = frameStart;
    const { clock } = this.opts;
    clock.tick();
    const now = clock.now();
    const nowMs = now.getTime();

    // Intro: ease the camera back from close-up over ~2.5 s.
    const introT = (performance.now() - this.introStart) / 2500;
    if (introT < 1) {
      const eased = 1 - Math.pow(1 - introT, 3);
      this.camera.position.lerpVectors(this.camStart, this.camEnd, eased);
      this.camera.lookAt(0, 0, 0);
    }

    this.earthFrame.rotation.y = earthRotation(now);
    kmToScene(sunDirection(now), this.sun.position).setLength(200);

    let needsStyle = false;
    for (const viz of this.sats.values()) {
      const p = eciAt(viz.orbiter, now);
      if (p) {
        kmToScene(p, viz.pos);
        viz.mesh.position.copy(viz.pos);
        if (!viz.hasPos) needsStyle = true;
        viz.hasPos = true;
      } else if (viz.hasPos) {
        viz.hasPos = false;
        needsStyle = true;
      }
      if (viz.visible && (!viz.orbit || Math.abs(nowMs - viz.orbitBuiltAt) > ORBIT_REBUILD_MS)) {
        this.rebuildOrbit(viz, now);
        needsStyle = true;
      }
    }
    if (needsStyle) this.applyStyles();

    const selected = this.selectedId ? this.sats.get(this.selectedId) : undefined;
    if (selected?.hasPos) {
      if (!this.groundTrack || Math.abs(nowMs - this.trackBuiltAt) > TRACK_REBUILD_MS) {
        this.rebuildGroundTrack(selected, now);
      }
      this.steerCamera(selected.pos);
    }

    this.updateLayers(nowMs);
    this.updateHover();
    this.updateTrajectory(nowMs);
    this.horizonTest([...this.trajIcons, this.observerIcon]);

    this.controls?.update();
    this.renderer.render(this.scene, this.camera);
  };

  /** Fly to the selected satellite, then (in follow mode) keep it in view. */
  private steerCamera(satPos: THREE.Vector3) {
    const dist = Math.max(satPos.length() + 35, 50);
    const target = this.tmp.copy(satPos).normalize().multiplyScalar(dist);
    if (this.fly) {
      const u = Math.min((performance.now() - this.fly.start) / 1200, 1);
      const eased = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      // Swing around the globe rather than cutting through it.
      const fromDir = this.tmp2.copy(this.fly.from).normalize();
      const toDir = target.clone().normalize();
      const dir = fromDir.lerp(toDir, eased);
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0); // exactly opposite: go over the pole
      dir.normalize();
      const len = this.fly.from.length() + (dist - this.fly.from.length()) * eased;
      this.camera.position.copy(dir.multiplyScalar(len));
      this.camera.lookAt(0, 0, 0);
      if (u >= 1) this.fly = null;
    } else if (this.follow) {
      // Turn toward the satellite at constant distance. A plain position lerp
      // cuts across the sphere and creeps inward every frame — at high
      // playback rates it ends up inside the satellite.
      const len = Math.max(this.camera.position.length(), satPos.length() + 12);
      const dir = this.tmp2.copy(this.camera.position).normalize().lerp(target.normalize(), 0.08);
      if (dir.lengthSq() > 1e-6) this.camera.position.copy(dir.setLength(len));
    }
  }
}
