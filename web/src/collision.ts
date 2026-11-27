import * as THREE from "three";

/** Axis-aligned box collider (world space, meters). */
export interface Box {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  /** solid boxes block bullets & sight; low clutter can be stepped on */
  tag?: string;
  /** last query id that visited this box (dedupe without allocating) */
  q?: number;
}

const CELL = 12;

/** Static world collision: a spatial hash of boxes. Ground is y = 0. */
export class Collision {
  boxes: Box[] = [];
  private grid = new Map<number, Box[]>();
  private query = 0;

  add(b: Box) {
    this.boxes.push(b);
    for (let gx = Math.floor(b.minX / CELL); gx <= Math.floor(b.maxX / CELL); gx++)
      for (let gz = Math.floor(b.minZ / CELL); gz <= Math.floor(b.maxZ / CELL); gz++) {
        const k = gx * 73856093 ^ gz * 19349663;
        let list = this.grid.get(k);
        if (!list) this.grid.set(k, (list = []));
        list.push(b);
      }
  }

  addCentered(x: number, z: number, w: number, d: number, h: number, y = 0, tag?: string) {
    const b = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y, maxY: y + h, tag };
    this.add(b);
    return b;
  }

  /** Boxes whose XZ footprint overlaps the given rect. */
  near(minX: number, minZ: number, maxX: number, maxZ: number, out: Box[] = []): Box[] {
    out.length = 0;
    this.query++;
    for (let gx = Math.floor(minX / CELL); gx <= Math.floor(maxX / CELL); gx++)
      for (let gz = Math.floor(minZ / CELL); gz <= Math.floor(maxZ / CELL); gz++) {
        const list = this.grid.get(gx * 73856093 ^ gz * 19349663);
        if (!list) continue;
        for (const b of list) {
          if (b.q === this.query) continue;
          b.q = this.query;
          if (b.maxX >= minX && b.minX <= maxX && b.maxZ >= minZ && b.minZ <= maxZ) out.push(b);
        }
      }
    return out;
  }

  private _near: Box[] = [];

  /**
   * Move a vertical capsule (radius r, height h, feet at pos.y) and resolve against boxes.
   * Returns the ground height under the capsule.
   */
  resolve(pos: THREE.Vector3, r: number, h: number, step = 0.5): number {
    const near = this.near(pos.x - r - 1, pos.z - r - 1, pos.x + r + 1, pos.z + r + 1, this._near);
    let ground = 0;
    for (let iter = 0; iter < 2; iter++) {
      for (const b of near) {
        if (b.maxY <= pos.y + step || b.minY >= pos.y + h) continue; // can step on it / above head
        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        let dx = pos.x - cx, dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          pos.x += (dx / d) * (r - d);
          pos.z += (dz / d) * (r - d);
        } else {
          // center inside box: push out along the shallowest axis
          const pushes = [pos.x - b.minX + r, b.maxX - pos.x + r, pos.z - b.minZ + r, b.maxZ - pos.z + r];
          const m = Math.min(...pushes);
          if (m === pushes[0]) pos.x -= pushes[0];
          else if (m === pushes[1]) pos.x += pushes[1];
          else if (m === pushes[2]) pos.z -= pushes[2];
          else pos.z += pushes[3];
          dx = dz = 0;
        }
      }
    }
    for (const b of near) {
      if (pos.x + r * 0.5 < b.minX || pos.x - r * 0.5 > b.maxX || pos.z + r * 0.5 < b.minZ || pos.z - r * 0.5 > b.maxZ) continue;
      if (b.maxY <= pos.y + step && b.maxY > ground) ground = b.maxY;
    }
    return ground;
  }

  /** Segment vs boxes. Returns hit distance fraction (0..1) or 1 if clear. */
  raycast(from: THREE.Vector3, to: THREE.Vector3, minHeight = 0): number {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    let best = 1;
    const near = this.near(Math.min(from.x, to.x), Math.min(from.z, to.z), Math.max(from.x, to.x), Math.max(from.z, to.z), this._near);
    for (const b of near) {
      if (b.maxY < minHeight) continue;
      let t0 = 0, t1 = best;
      const axes: [number, number, number, number][] = [
        [from.x, dx, b.minX, b.maxX], [from.y, dy, b.minY, b.maxY], [from.z, dz, b.minZ, b.maxZ],
      ];
      let ok = true;
      for (const [o, d, mn, mx] of axes) {
        if (Math.abs(d) < 1e-9) {
          if (o < mn || o > mx) { ok = false; break; }
        } else {
          let ta = (mn - o) / d, tb = (mx - o) / d;
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) { ok = false; break; }
        }
      }
      if (ok && t0 < best) best = t0;
    }
    return best;
  }

  lineOfSight(a: THREE.Vector3, b: THREE.Vector3) {
    return this.raycast(a, b, 0.9) >= 0.999;
  }
}
