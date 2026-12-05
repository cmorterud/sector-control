// Draws a DebrisField with hardware instancing: one shared unit box, one
// instanced draw per shade in use (two shades a kind), with a transform per
// piece. A crater's worth of one ground's clods is one or two draws however
// many pieces fly, where each piece used to be an entity of its own. The
// per-piece data is a 64-byte matrix, uploaded only when the field changed.
import * as pc from "playcanvas";
import { DebrisField, debrisColors, type DebrisChip } from "./debris-field";
import type { DebrisKind } from "./environment-effects";

export const debrisInstanceBytes = 64;

export class DebrisInstances {
  readonly data: Float32Array;
  count = 0;
  private rotation = new pc.Quat();
  private matrix = new pc.Mat4();
  private scale = new pc.Vec3();
  private position = new pc.Vec3();
  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity * 16);
  }
  // Write each piece's transform, shrunk by its fade; returns how many.
  write(pieces: readonly DebrisChip[]) {
    this.count = 0;
    for (const p of pieces) {
      if (this.count >= this.capacity) break;
      const fade = DebrisField.fade(p);
      if (fade <= 0) continue;
      this.rotation.setFromEulerAngles(p.rotation.x, p.rotation.y, p.rotation.z);
      this.matrix.setTRS(this.position.set(p.at.x, p.at.y, p.at.z), this.rotation, this.scale.set(p.size.x * fade, p.size.y * fade, p.size.z * fade));
      this.data.set(this.matrix.data, this.count * 16);
      this.count++;
    }
    return this.count;
  }
}

// The shade a piece is drawn in: its kind and which of the kind's two colours.
export const debrisShade = (p: Pick<DebrisChip, "kind" | "tint">) => `${p.kind}:${p.tint}`;

type Layer = { instances: DebrisInstances; buffer: pc.VertexBuffer; meshInstance: pc.MeshInstance; material: pc.StandardMaterial };
export class DebrisView {
  readonly root: pc.Entity;
  private layers = new Map<string, Layer>();
  private mesh: pc.Mesh;
  private drawn = -1;
  private buckets = new Map<string, DebrisChip[]>();
  stats = { pieces: 0, peak: 0, draws: 0 };
  constructor(private app: pc.AppBase, parent: pc.Entity, readonly capacity: number) {
    this.root = new pc.Entity("debris");
    parent.addChild(this.root);
    this.mesh = pc.Mesh.fromGeometry(app.graphicsDevice, new pc.BoxGeometry());
  }
  // Built the first time a shade is needed, then kept for the match.
  private layer(shade: string): Layer {
    let layer = this.layers.get(shade);
    if (layer) return layer;
    const [kind, tint] = shade.split(":") as [DebrisKind, string];
    const device = this.app.graphicsDevice;
    const material = new pc.StandardMaterial();
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(debrisColors[kind][Number(tint)].slice(i, i + 2), 16) / 255);
    material.diffuse = new pc.Color(r, g, b);
    material.gloss = kind === "metal" ? 0.35 : 0.1;
    material.update();
    const instances = new DebrisInstances(this.capacity);
    const buffer = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device), this.capacity, { usage: pc.BUFFER_DYNAMIC, data: instances.data });
    const entity = new pc.Entity(`debris ${shade}`);
    this.root.addChild(entity);
    const meshInstance = new pc.MeshInstance(this.mesh, material, entity);
    meshInstance.setInstancing(buffer);
    meshInstance.instancingCount = 0;
    // Leaves are too thin to cast a shadow worth drawing.
    const shadow = kind !== "leaf";
    meshInstance.castShadow = shadow;
    // The pieces span the whole battle; never cull the batch.
    meshInstance.cull = false;
    meshInstance.visible = false;
    entity.addComponent("render", { meshInstances: [meshInstance], castShadows: shadow, receiveShadows: true });
    layer = { instances, buffer, meshInstance, material };
    this.layers.set(shade, layer);
    return layer;
  }
  draw(field: DebrisField) {
    if (field.revision === this.drawn) return;
    this.drawn = field.revision;
    for (const bucket of this.buckets.values()) bucket.length = 0;
    for (const p of field.pieces) {
      const shade = debrisShade(p);
      const bucket = this.buckets.get(shade);
      if (bucket) bucket.push(p); else this.buckets.set(shade, [p]);
    }
    let total = 0, draws = 0;
    for (const [shade, pieces] of this.buckets) {
      if (!pieces.length && !this.layers.has(shade)) continue;
      const layer = this.layer(shade), count = layer.instances.write(pieces);
      total += count;
      if (count) draws++;
      layer.meshInstance.visible = count > 0;
      layer.meshInstance.instancingCount = count;
      if (count) layer.buffer.setData(layer.instances.data);
    }
    this.stats.pieces = total;
    this.stats.draws = draws;
    this.stats.peak = Math.max(this.stats.peak, total);
  }
  destroy() {
    this.root.destroy();
    for (const layer of this.layers.values()) {
      layer.buffer.destroy();
      layer.material.destroy();
    }
    this.layers.clear();
    this.mesh.destroy();
  }
}
