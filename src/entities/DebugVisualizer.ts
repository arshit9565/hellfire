import * as THREE from 'three';
import type { FighterRuntime } from '../engine/types';

interface FighterWireframes {
  head: THREE.Mesh;
  torso: THREE.Mesh;
  legs: THREE.Mesh;
  hitbox: THREE.Mesh;
}

export class DebugVisualizer {
  private group = new THREE.Group();
  private sphereGeo = new THREE.SphereGeometry(1, 12, 10);
  private hurtMat = new THREE.MeshBasicMaterial({
    color: '#8A2BE2',
    wireframe: true,
    transparent: true,
    opacity: 0.72
  });
  private hitMat = new THREE.MeshBasicMaterial({
    color: '#C8001E',
    wireframe: true,
    transparent: true,
    opacity: 0.92
  });
  private fighters: [FighterWireframes, FighterWireframes];

  constructor(scene: THREE.Scene) {
    const createPair = (): FighterWireframes => {
      const head = new THREE.Mesh(this.sphereGeo, this.hurtMat);
      const torso = new THREE.Mesh(this.sphereGeo, this.hurtMat);
      const legs = new THREE.Mesh(this.sphereGeo, this.hurtMat);
      const hitbox = new THREE.Mesh(this.sphereGeo, this.hitMat);
      hitbox.visible = false;
      this.group.add(head, torso, legs, hitbox);
      return { head, torso, legs, hitbox };
    };

    this.fighters = [createPair(), createPair()];
    this.group.visible = false;
    scene.add(this.group);
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public update(p1: FighterRuntime, p2: FighterRuntime): void {
    if (!this.group.visible) return;
    this.syncFighter(this.fighters[0], p1);
    this.syncFighter(this.fighters[1], p2);
  }

  private syncFighter(wf: FighterWireframes, f: FighterRuntime): void {
    wf.head.position.set(f.hurtboxes.head.x, f.hurtboxes.head.y, f.hurtboxes.head.z);
    wf.head.scale.setScalar(f.hurtboxes.head.radius);

    wf.torso.position.set(f.hurtboxes.torso.x, f.hurtboxes.torso.y, f.hurtboxes.torso.z);
    wf.torso.scale.setScalar(f.hurtboxes.torso.radius);

    wf.legs.position.set(f.hurtboxes.legs.x, f.hurtboxes.legs.y, f.hurtboxes.legs.z);
    wf.legs.scale.setScalar(f.hurtboxes.legs.radius);

    if (f.activeHitbox) {
      wf.hitbox.visible = true;
      wf.hitbox.position.set(f.activeHitbox.x, f.activeHitbox.y, f.activeHitbox.z);
      wf.hitbox.scale.setScalar(f.activeHitbox.radius);
    } else {
      wf.hitbox.visible = false;
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.sphereGeo.dispose();
    this.hurtMat.dispose();
    this.hitMat.dispose();
  }
}
