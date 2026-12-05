import * as pc from "playcanvas";
import { FxQuads } from "./fx-quads";
import { backdropBoxMesh } from "./backdrop";
import { duckboards } from "./battlefield";
import { groundHeight, type MapDefinition } from "./map";
import type { Crater } from "./destruction";
import { fillCrater } from "./no-mans-land";
import { duckboardTracks, floatingAt, floatingDebris, trackSurface, type FloatingPiece } from "./ypres-dressing";
import {
  freshPondLevel, freshPondRules, floodStrips, pondLevel, puddleMaskPixels, puddleThreshold, rainAtlasPixels, rainDirection, rainDropCount, rainDrops,
  rainPonds, rainRippleNormals, trenchWaterLevel, waterDepth, weatherRules, type RainDrop,
} from "./weather";

type Quality = keyof typeof rainDropCount;
const boardKey = (x: number, z: number) => `${Math.round(x * 2)}:${Math.round(z * 2)}`;
type Splash = { x: number; y: number; z: number; age: number; life: number; size: number; water: boolean; board: boolean };
type Ring = { x: number; y: number; z: number; age: number; life: number; size: number };

const splashCount = { low: 60, medium: 140, high: 200 } as const;
// Rings spreading where drops land on standing water (shell holes, flooded
// trench floors), round the viewer. Flat quads in the same mesh as the drops.
export const ringCount = { low: 24, medium: 56, high: 80 } as const;

// Rain over the viewer and the water it raises (src/weather.ts): drops and
// splashes as quads in one dynamic mesh (one draw), the shell holes' water
// as one mesh whose levels rise, and the trench floors' water as one sheet
// whose pools spread. Nothing here is per drop or per pond on the GPU side.
export class RainView {
  readonly root: pc.Entity;
  private quads: FxQuads;
  private mesh: pc.Mesh;
  private drops: RainDrop[] = [];
  private splashes: Splash[] = [];
  private rings: Ring[] = [];
  // Plank tops (trench duckboards and Ypres tracks) on a half-metre grid.
  private boards = new Map<string, number>();
  private tracks: (x: number, z: number) => number | undefined;
  private floating: { mesh: pc.Mesh; pieces: FloatingPiece[]; local: { positions: number[]; normals: number[] }[]; positions: Float32Array; normals: Float32Array } | undefined;
  private seconds = 0;
  private ponds: { mesh: pc.Mesh; positions: Float32Array; flood: number } | undefined;
  // Craters blown during the match, filling (polish D4).
  private fresh: { x: number; z: number; low: number; high: number; edge: number[]; bornAt: number; crater: Crater }[] = [];
  private freshMesh: { entity: pc.Entity; mesh: pc.Mesh; positions: Float32Array; dirty: boolean; levels: number[] } | undefined;
  private trench: { entity: pc.Entity; material: pc.StandardMaterial; flood: number } | undefined;
  private water: pc.StandardMaterial;
  private textures: pc.Texture[] = [];
  private rippleTime = 0;
  stats = { drops: 0, splashes: 0, rings: 0, floating: 0 };
  constructor(private app: pc.AppBase, parent: pc.Entity, private map: MapDefinition, private quality: Quality) {
    const device = app.graphicsDevice;
    this.root = new pc.Entity("rain");
    parent.addChild(this.root);
    const texture = (name: string, width: number, height: number, pixels: Uint8Array, repeat: boolean) => {
      const t = new pc.Texture(device, {
        name, width, height, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
        minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
        addressU: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE, addressV: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
      });
      (t.lock() as Uint8Array).set(pixels);
      t.unlock();
      this.textures.push(t);
      return t;
    };
    // Drops and splashes: unlit, faintly lighter than the sky behind them.
    const atlas = texture("rain atlas", 96, 32, rainAtlasPixels(32), false);
    const streaks = new pc.StandardMaterial();
    streaks.diffuse = new pc.Color(0, 0, 0);
    streaks.emissive = new pc.Color(1, 1, 1);
    streaks.emissiveVertexColor = true;
    streaks.emissiveVertexColorChannel = "rgb";
    streaks.opacityMap = atlas;
    streaks.opacityMapChannel = "a";
    streaks.opacityVertexColor = true;
    streaks.opacityVertexColorChannel = "a";
    streaks.blendType = pc.BLEND_NORMAL;
    streaks.depthWrite = false;
    streaks.cull = pc.CULLFACE_NONE;
    streaks.useLighting = false;
    streaks.update();
    this.quads = new FxQuads(rainDropCount.high + splashCount.high + ringCount.high, 3, 1);
    const mesh = (this.mesh = new pc.Mesh(device));
    mesh.setPositions(this.quads.positions);
    const normals = new Float32Array(this.quads.capacity * 12);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    mesh.setNormals(normals);
    mesh.setUvs(0, this.quads.uvs);
    mesh.setColors32(this.quads.colors);
    mesh.setIndices(this.quads.indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const drops = new pc.Entity("falling rain"), instance = new pc.MeshInstance(mesh, streaks, drops);
    instance.castShadow = false;
    // The box follows the eye; never cull it.
    instance.cull = false;
    drops.addComponent("render", { meshInstances: [instance], castShadows: false, receiveShadows: false });
    this.root.addChild(drops);
    // Standing water, pocked by the rain.
    const ripples = texture("rain ripples", 128, 128, rainRippleNormals(128), true);
    const water = (this.water = new pc.StandardMaterial());
    // Brown with silt: it takes the grey of the sky only at a glance.
    water.diffuse = new pc.Color().fromString("#4a4334");
    water.specular = new pc.Color().fromString("#666c6b");
    water.gloss = 0.84;
    water.emissive = new pc.Color().fromString("#1c1a16");
    water.normalMap = ripples;
    water.normalMapTiling.set(0.9, 0.9);
    water.bumpiness = 0.55;
    water.update();
    this.buildPonds();
    this.buildFloating();
    for (const p of duckboards(map))
      for (let dz = -1; dz <= 1; dz += 0.5)
        for (const dx of [-0.5, 0, 0.5]) this.boards.set(boardKey(p.x + dx, p.z + dz), groundHeight(p.x + dx, p.z + dz, map) + 0.048);
    this.tracks = trackSurface(duckboardTracks(map));
    this.buildTrenchWater(texture("trench puddles", 128, 128, puddleMaskPixels(128), true), ripples);
  }
  // A new crater fills from dry. Ponds it cut into are measured again.
  addCrater(crater: Crater, now: number) {
    if (crater.radius < freshPondRules.minRadius) return;
    const hit = this.fresh.filter((p) => Math.hypot(p.x - crater.x, p.z - crater.z) < crater.radius + Math.max(...p.edge));
    this.fresh = this.fresh.filter((p) => !hit.includes(p));
    for (const old of [...hit.map((p) => ({ crater: p.crater, bornAt: p.bornAt })), { crater, bornAt: now }]) {
      const high = fillCrater({ x: old.crater.x, z: old.crater.z, radius: old.crater.radius }, this.map, weatherRules.pondDepth, 0.08, true);
      if (!high || this.fresh.some((p) => Math.hypot(p.x - high.x, p.z - high.z) < 1)) continue;
      this.fresh.push({ x: high.x, z: high.z, low: high.floor - 0.05, high: high.y, edge: high.edge, bornAt: old.bornAt, crater: old.crater });
    }
    while (this.fresh.length > freshPondRules.cap) this.fresh.shift();
    this.buildFreshPonds();
  }
  get freshPonds() { return this.fresh.length; }
  private buildFreshPonds() {
    if (this.freshMesh) { this.freshMesh.entity.destroy(); this.freshMesh.mesh.destroy(); this.freshMesh = undefined; }
    if (!this.fresh.length) return;
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (const p of this.fresh) {
      const centre = positions.length / 3, n = p.edge.length;
      positions.push(p.x, p.low, p.z);
      uvs.push(p.x / 2, p.z / 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = p.x + Math.cos(a) * p.edge[i], z = p.z + Math.sin(a) * p.edge[i];
        positions.push(x, p.low, z);
        uvs.push(x / 2, z / 2);
        indices.push(centre, centre + 1 + ((i + 1) % n), centre + 1 + i);
      }
      for (let i = 0; i <= n; i++) normals.push(0, 1, 0);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const entity = new pc.Entity("filling shell holes");
    entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, this.water, entity)], castShadows: false });
    this.root.addChild(entity);
    this.freshMesh = { entity, mesh, positions: new Float32Array(positions), dirty: true, levels: this.fresh.map(() => -1e9) };
  }
  private drawFreshPonds(seconds: number, flood: number) {
    const m = this.freshMesh;
    if (!m) return;
    let k = 0, changed = m.dirty;
    this.fresh.forEach((p, j) => {
      const y = freshPondLevel(p, seconds - p.bornAt, flood);
      const move = Math.abs(y - m.levels[j]) > 0.004;
      if (move) { m.levels[j] = y; changed = true; }
      for (let i = 0; i <= p.edge.length; i++, k++) if (move) m.positions[k * 3 + 1] = y;
    });
    if (!changed) return;
    m.dirty = false;
    m.mesh.setPositions(m.positions);
    m.mesh.update(pc.PRIMITIVE_TRIANGLES, false);
  }
  private buildPonds() {
    const ponds = rainPonds(this.map);
    if (!ponds.length) return;
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (const p of ponds) {
      const centre = positions.length / 3, n = p.edge.length;
      positions.push(p.x, p.high, p.z);
      uvs.push(p.x / 2, p.z / 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = p.x + Math.cos(a) * p.edge[i], z = p.z + Math.sin(a) * p.edge[i];
        positions.push(x, p.high, z);
        uvs.push(x / 2, z / 2);
        indices.push(centre, centre + 1 + ((i + 1) % n), centre + 1 + i);
      }
      for (let i = 0; i <= n; i++) normals.push(0, 1, 0);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const entity = new pc.Entity("flooded shell holes");
    entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, this.water, entity)], castShadows: false });
    this.root.addChild(entity);
    this.ponds = { mesh, positions: new Float32Array(positions), flood: -1 };
  }
  // Wreckage afloat on the shell-hole ponds (Ypres): one small mesh whose
  // pieces ride the level up and drift and bob a little.
  private buildFloating() {
    const pieces = floatingDebris(this.map);
    if (!pieces.length) return;
    const local = pieces.map((p) => {
      const m = backdropBoxMesh([p.box]);
      return { positions: [...m.positions], normals: [...m.normals] };
    });
    const all = backdropBoxMesh(pieces.map((p) => p.box));
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(all.positions);
    mesh.setNormals(all.normals);
    mesh.setColors(all.colors);
    mesh.setIndices(all.indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const material = new pc.StandardMaterial();
    material.diffuseVertexColor = true;
    material.gloss = 0.45;
    material.specular = new pc.Color().fromString("#3a3d38");
    material.update();
    const entity = new pc.Entity("floating wreckage"), instance = new pc.MeshInstance(mesh, material, entity);
    // Pieces move every frame; the ponds' spread is small, never cull.
    instance.cull = false;
    entity.addComponent("render", { meshInstances: [instance], castShadows: false });
    this.root.addChild(entity);
    this.floating = { mesh, pieces, local, positions: new Float32Array(all.positions.length), normals: new Float32Array(all.normals.length) };
  }
  private drawFloating(flood: number) {
    const f = this.floating;
    if (!f) return;
    const ponds = rainPonds(this.map);
    let o = 0;
    f.pieces.forEach((piece, i) => {
      const pond = ponds[piece.pond], at = floatingAt(piece, pond, pondLevel(pond, flood), this.seconds);
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw), { positions, normals } = f.local[i];
      for (let k = 0; k < positions.length; k += 3, o += 3) {
        const x = positions[k], z = positions[k + 2], nx = normals[k], nz = normals[k + 2];
        f.positions[o] = at.x + x * c + z * s;
        f.positions[o + 1] = at.y + positions[k + 1] - piece.box.h * 0.6;
        f.positions[o + 2] = at.z - x * s + z * c;
        f.normals[o] = nx * c + nz * s;
        f.normals[o + 1] = normals[k + 1];
        f.normals[o + 2] = -nx * s + nz * c;
      }
    });
    f.mesh.setPositions(f.positions);
    f.mesh.setNormals(f.normals);
    f.mesh.update(pc.PRIMITIVE_TRIANGLES, false);
    this.stats.floating = f.pieces.length;
  }
  private boardTop(x: number, z: number) {
    return this.boards.get(boardKey(x, z)) ?? this.tracks(x, z);
  }
  private buildTrenchWater(mask: pc.Texture, ripples: pc.Texture) {
    const strips = floodStrips(this.map);
    if (!strips.length) return;
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (const s of strips) {
      const first = positions.length / 3;
      for (const [x, z] of [[s.x0, s.z0], [s.x0, s.z1], [s.x1, s.z1], [s.x1, s.z0]]) {
        positions.push(x, 0, z);
        normals.push(0, 1, 0);
        uvs.push(x / 5, z / 5);
      }
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    const mesh = new pc.Mesh(this.app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    // The same water, cut by the puddle mask: opaque, so no sorting.
    const material = this.water.clone() as pc.StandardMaterial;
    material.normalMap = ripples;
    material.normalMapTiling.set(2.2, 2.2);
    material.opacityMap = mask;
    material.opacityMapChannel = "a";
    material.alphaTest = puddleThreshold(0);
    material.update();
    const entity = new pc.Entity("flooded trench floors");
    entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material, entity)], castShadows: false });
    this.root.addChild(entity);
    this.trench = { entity, material, flood: -1 };
  }
  setQuality(quality: Quality) { this.quality = quality; }
  // `intensity` is the shower's strength (src/weather.ts rainIntensity).
  draw(eye: pc.Vec3, right: pc.Vec3, up: pc.Vec3, seconds: number, flood: number, intensity: number, dt: number) {
    this.seconds = seconds;
    this.drawWater(flood, dt);
    this.drawFreshPonds(seconds, flood);
    this.drawFloating(flood);
    const q = this.quads;
    q.begin([eye.x, eye.y, eye.z], [right.x, right.y, right.z], [up.x, up.y, up.z]);
    // Between showers only a drizzle falls.
    const count = Math.round(rainDropCount[this.quality] * (0.1 + 0.9 * intensity));
    const drops = rainDrops(eye, seconds, count, this.drops), [dx, dy, dz] = rainDirection;
    for (let i = 0; i < drops; i++) {
      const d = this.drops[i], distance = Math.hypot(d.x - eye.x, d.y - eye.y, d.z - eye.z);
      // About a pixel wide wherever it falls.
      q.axial(d.x, d.y, d.z, dx, dy, dz, d.length, 0.009 + distance * 0.0014, 0, 0.8, 0.84, 0.87, d.alpha * (0.2 + 0.14 * intensity));
    }
    this.stats.drops = drops;
    this.drawSplashes(eye, dt, intensity);
    this.drawRings(eye, dt, intensity);
    q.end();
    this.mesh.setPositions(q.positions);
    this.mesh.setUvs(0, q.uvs);
    this.mesh.setColors32(q.colors);
    this.mesh.update(pc.PRIMITIVE_TRIANGLES, false);
  }
  // Drops landing round the viewer: a short-lived fleck on the mud or a
  // brighter one on water, each where the ground (or the water) is.
  private drawSplashes(eye: pc.Vec3, dt: number, intensity: number) {
    const wanted = Math.round(splashCount[this.quality] * intensity), flood = this.flood;
    while (this.splashes.length < wanted) this.splashes.push({ x: 0, y: 0, z: 0, age: 1, life: 0, size: 0, water: false, board: false });
    let live = 0;
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      s.age += dt;
      if (s.age >= s.life) {
        if (i >= wanted) continue;
        const a = Math.random() * Math.PI * 2, r = 1 + Math.sqrt(Math.random()) * 10;
        s.x = eye.x + Math.cos(a) * r;
        s.z = eye.z + Math.sin(a) * r;
        const ground = groundHeight(s.x, s.z, this.map), depth = waterDepth(s, this.map, flood);
        // A plank above the water takes the drop: it bursts on the wood.
        const board = this.boardTop(s.x, s.z);
        s.board = board !== undefined && board > ground + depth;
        s.y = s.board ? board! + 0.015 : ground + depth + 0.03;
        s.age = 0;
        s.life = (s.board ? 0.16 : 0.12) + Math.random() * 0.12;
        s.size = s.board ? 0.16 : depth > 0 ? 0.13 : 0.1;
        s.water = depth > 0 && !s.board;
      }
      const t = s.age / s.life, grow = 0.5 + t * 0.8;
      if (this.quads.sprite(s.x, s.y + t * (s.board ? 0.07 : 0.04), s.z, s.size * grow, s.size * 0.6 * grow, 0, 1, 0.82, 0.86, 0.88, (1 - t) * (s.board ? 0.6 : s.water ? 0.32 : 0.45))) live++;
    }
    this.stats.splashes = live;
  }
  // Rings where drops strike standing water, spreading and fading.
  private drawRings(eye: pc.Vec3, dt: number, intensity: number) {
    const wanted = Math.round(ringCount[this.quality] * (0.4 + 0.6 * intensity)), flood = this.flood;
    while (this.rings.length < wanted) this.rings.push({ x: 0, y: 0, z: 0, age: 1, life: 0, size: 0 });
    let live = 0;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.life) {
        if (i >= wanted) continue;
        // A few tries for a spot on the water; else wait a beat and try again.
        r.life = 0;
        for (let k = 0; k < 4; k++) {
          const a = Math.random() * Math.PI * 2, d = 0.8 + Math.sqrt(Math.random()) * 9;
          const x = eye.x + Math.cos(a) * d, z = eye.z + Math.sin(a) * d, depth = waterDepth({ x, z }, this.map, flood);
          if (depth <= 0.005) continue;
          const board = this.boardTop(x, z), y = groundHeight(x, z, this.map) + depth;
          if (board !== undefined && board > y) continue;
          r.x = x; r.z = z; r.y = y + 0.006;
          r.life = 0.45 + Math.random() * 0.35;
          r.size = 0.16 + Math.random() * 0.16;
          break;
        }
        r.age = r.life ? 0 : -Math.random() * 0.2;
        if (!r.life) { r.life = 0.001; continue; }
      }
      if (r.age < 0) continue;
      const t = r.age / r.life, radius = r.size * (0.25 + t * 0.9);
      if (this.quads.oriented(r.x, r.y, r.z, radius, 0, 0, 0, 0, radius, 2, 0.78, 0.82, 0.84, (1 - t) ** 1.5 * 0.42)) live++;
    }
    this.stats.rings = live;
  }
  private flood = 0;
  private drawWater(flood: number, dt: number) {
    this.flood = flood;
    // The pocks shift in jumps, about twelve times a second.
    this.rippleTime += dt;
    if (this.rippleTime > 1 / 12) {
      this.rippleTime = 0;
      const u = Math.random(), v = Math.random();
      this.water.normalMapOffset.set(u, v);
      this.water.update();
      if (this.trench) {
        this.trench.material.normalMapOffset.set(v, u);
        this.trench.material.update();
      }
    }
    // Levels move a few millimetres a minute: rewrite them only when they show.
    const ponds = this.ponds;
    if (ponds && Math.abs(flood - ponds.flood) > 0.004) {
      ponds.flood = flood;
      let k = 0;
      for (const p of rainPonds(this.map)) {
        const y = pondLevel(p, flood);
        for (let i = 0; i <= p.edge.length; i++, k++) ponds.positions[k * 3 + 1] = y;
      }
      ponds.mesh.setPositions(ponds.positions);
      ponds.mesh.update(pc.PRIMITIVE_TRIANGLES, false);
    }
    const trench = this.trench;
    if (trench && Math.abs(flood - trench.flood) > 0.004) {
      trench.flood = flood;
      trench.entity.setLocalPosition(0, trenchWaterLevel(flood), 0);
      trench.material.alphaTest = puddleThreshold(flood);
      trench.material.update();
    }
  }
  destroy() {
    this.root.destroy();
    this.mesh.destroy();
    this.ponds?.mesh.destroy();
    this.freshMesh?.mesh.destroy();
    this.floating?.mesh.destroy();
    for (const t of this.textures) t.destroy();
  }
}
