import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";

export interface Models {
  robot: GLTF;
  drone: GLTF;
  blaster: GLTF;
  heavyBlaster: GLTF;
}

export async function loadModels(onProgress: (f: number) => void): Promise<Models> {
  const loader = new GLTFLoader();
  const files = ["robot", "enemy-flying", "blaster", "blaster-repeater"];
  const done = new Array(files.length).fill(0);
  const res = await Promise.all(files.map((f, i) => loader.loadAsync(`/models/${f}.glb`, e => {
    if (e.total) { done[i] = e.loaded / e.total; onProgress(done.reduce((a, b) => a + b, 0) / files.length); }
  })));
  onProgress(1);
  return { robot: res[0], drone: res[1], blaster: res[2], heavyBlaster: res[3] };
}

export type Skin = "player" | "rogue" | "enforcer";

const SKINS: Record<Skin, { main: string; grey: string; eye: string; eyeI: number }> = {
  player: { main: "#c8692e", grey: "#5d6469", eye: "#46f0ff", eyeI: 3 },
  rogue: { main: "#2a2c30", grey: "#45403c", eye: "#ff2030", eyeI: 4 },
  enforcer: { main: "#5a1e1a", grey: "#2b2d31", eye: "#ff5a1e", eyeI: 5 },
};

/** A skinned, animated clone of the robot, normalised to `height` meters. */
export function makeRobot(m: Models, skin: Skin, height: number) {
  const root = SkeletonUtils.clone(m.robot.scene) as THREE.Object3D;
  const box = new THREE.Box3().setFromObject(m.robot.scene);
  const s = height / (box.max.y - box.min.y);
  root.scale.setScalar(s);
  const k = SKINS[skin];
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false; // skinned bounds are unreliable
    const src = mesh.material as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.45 });
    if (src.name === "Main") mat.color.set(k.main);
    else if (src.name === "Grey") mat.color.set(k.grey);
    else { // "Black": visor/eyes area
      mat.color.set("#0a0c0e");
      mat.emissive.set(k.eye);
      mat.emissiveIntensity = 0.0;
      mat.roughness = 0.2;
      mat.userData.visor = true;
    }
    mesh.material = mat;
  });
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of m.robot.animations) actions.set(clip.name, mixer.clipAction(clip));
  root.updateMatrixWorld(true);
  return { root, mixer, actions, scale: s };
}

/** Attach `child` (authored in world meters) to a bone, cancelling the bone's own world scale. */
export function attachToBone(bone: THREE.Object3D, child: THREE.Object3D, offset = new THREE.Vector3()) {
  bone.updateWorldMatrix(true, false);
  const ws = new THREE.Vector3();
  bone.getWorldScale(ws);
  child.scale.divide(ws);
  child.position.copy(offset).divide(ws);
  bone.add(child);
  return child;
}

export function cloneStatic(g: GLTF, size: number) {
  const o = g.scene.clone(true);
  const box = new THREE.Box3().setFromObject(g.scene);
  const sz = new THREE.Vector3();
  box.getSize(sz);
  o.scale.setScalar(size / Math.max(sz.x, sz.y, sz.z));
  o.traverse(c => { if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).castShadow = true; });
  return o;
}

/** Simple animation state helper with crossfades. */
export class Animator {
  current = "";
  constructor(public actions: Map<string, THREE.AnimationAction>) {}
  play(name: string, fade = 0.2, once = false, timeScale = 1) {
    const a = this.actions.get(name);
    if (!a || (this.current === name && !once)) { if (a) a.timeScale = timeScale; return; }
    const prev = this.actions.get(this.current);
    a.reset();
    a.timeScale = timeScale;
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.enabled = true;
    a.play();
    if (prev && prev !== a) prev.crossFadeTo(a, fade, false);
    this.current = name;
  }
}
