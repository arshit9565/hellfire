import * as THREE from 'three';
import type { FighterRuntime, SpecialCinematicState } from './types';

export class MidpointCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private currentLookAt = new THREE.Vector3(0, 1.05, 0);
  private currentPos = new THREE.Vector3(0, 2.35, 6.2);
  private shakeIntensity = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(44, aspect, 0.1, 100);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.38, Math.max(this.shakeIntensity, amount));
  }

  public reset(): void {
    this.currentLookAt.set(0, 1.05, 0);
    this.currentPos.set(0, 2.35, 6.2);
    this.shakeIntensity = 0;
  }

  public update(
    p1: FighterRuntime,
    p2: FighterRuntime,
    dt: number,
    cinematic: SpecialCinematicState | null = null
  ): void {
    if (cinematic && cinematic.active) {
      this.updateCinematic(cinematic, p1, p2, dt);
      return;
    }

    const midX = (p1.x + p2.x) * 0.5;
    const midY = Math.max(0.95, 1.05 + (p1.y + p2.y) * 0.22);
    const midZ = (p1.z + p2.z) * 0.5;

    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const dist = Math.hypot(dx, dz);

    let perpX = 0;
    let perpZ = 1;
    if (dist > 0.05) {
      const nx = dx / dist;
      const nz = dz / dist;
      perpX = -nz;
      perpZ = nx;
      if (perpZ < 0.25) {
        perpX *= 0.45;
        perpZ = 0.89;
        const len = Math.hypot(perpX, perpZ);
        perpX /= len;
        perpZ /= len;
      }
    }

    const zoomDist = THREE.MathUtils.clamp(3.8 + dist * 0.88, 4.4, 8.8);
    const targetCamPos = new THREE.Vector3(
      midX + perpX * zoomDist,
      1.95 + dist * 0.14,
      midZ + perpZ * zoomDist
    );
    const targetLook = new THREE.Vector3(midX, midY, midZ);

    const smooth = 1 - Math.exp(-8.5 * dt);
    this.currentPos.lerp(targetCamPos, smooth);
    this.currentLookAt.lerp(targetLook, smooth);

    this.applyShakeAndLook(dt);
  }

  private updateCinematic(
    cin: SpecialCinematicState,
    p1: FighterRuntime,
    p2: FighterRuntime,
    dt: number
  ): void {
    const att = cin.attackerSlot === 0 ? p1 : p2;
    const def = cin.defenderSlot === 0 ? p1 : p2;
    const t = cin.tick / Math.max(1, cin.totalTicks);

    let targetCamPos = new THREE.Vector3(att.x, 2.0, att.z + 3.5);
    let targetLook = new THREE.Vector3(def.x, 1.2, def.z);

    switch (cin.specialId) {
      case 'hulk_smash': {
        const angle = t * Math.PI * 0.75;
        targetCamPos.set(
          def.x + Math.sin(angle) * 3.1,
          t < 0.45 ? 1.4 + t * 2.4 : 1.35,
          def.z + Math.cos(angle) * 3.1
        );
        targetLook.set(def.x, Math.max(0.45, def.y + 0.8), def.z);
        break;
      }
      case 'penance_chain': {
        const orbit = t * Math.PI * 1.4;
        targetCamPos.set(
          att.x + Math.sin(orbit) * 4.2,
          2.2,
          att.z + Math.cos(orbit) * 4.2
        );
        targetLook.set(
          (att.x + def.x) * 0.5,
          1.25,
          (att.z + def.z) * 0.5
        );
        break;
      }
      case 'latverian_rift': {
        if (t < 0.28) {
          targetCamPos.set(att.x + 1.1, 1.65, att.z + 2.3);
          targetLook.set(att.x, 1.4, att.z);
        } else if (t < 0.62) {
          targetCamPos.set(def.x - 1.5, 2.2, def.z + 3.2);
          targetLook.set(def.x, 1.0, def.z);
        } else {
          targetCamPos.set(def.x + 1.8, 2.4, def.z + 3.8);
          targetLook.set(def.x, Math.max(0.8, def.y + 0.4), def.z);
        }
        break;
      }
      case 'airstrike_lockon': {
        if (t < 0.3) {
          targetCamPos.set(att.x - 1.2, 1.45, att.z + 2.4);
          targetLook.set(att.x, 1.25, att.z);
        } else {
          targetCamPos.set(def.x + 2.2, 2.6, def.z + 4.4);
          targetLook.set(def.x, 1.1, def.z);
        }
        break;
      }
      default: {
        targetCamPos.set((att.x + def.x) * 0.5, 1.8, 3.8);
        targetLook.set(def.x, 1.2, def.z);
      }
    }

    const smooth = 1 - Math.exp(-11 * dt);
    this.currentPos.lerp(targetCamPos, smooth);
    this.currentLookAt.lerp(targetLook, smooth);
    this.applyShakeAndLook(dt);
  }

  private applyShakeAndLook(dt: number): void {
    const shakeOffset = new THREE.Vector3();
    if (this.shakeIntensity > 0.002) {
      shakeOffset.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity * 0.5
      );
      this.shakeIntensity *= Math.exp(-14 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.copy(this.currentPos).add(shakeOffset);
    this.camera.lookAt(this.currentLookAt);
  }
}
