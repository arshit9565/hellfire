import * as THREE from 'three';
import type { CombatEvent, Vec3 } from '../engine/types';

interface SparkParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface AmbientEmber {
  mesh: THREE.Mesh;
  speedY: number;
  driftPhase: number;
  radius: number;
}

export class ParticleSystem {
  private group = new THREE.Group();
  private sparks: SparkParticle[] = [];
  private embers: AmbientEmber[] = [];
  private sparkGeo: THREE.OctahedronGeometry;
  private emberGeo: THREE.OctahedronGeometry;

  constructor(scene: THREE.Scene) {
    this.sparkGeo = new THREE.OctahedronGeometry(0.06, 0);
    this.emberGeo = new THREE.OctahedronGeometry(0.03, 0);

    // Pre-allocate pooled hit sparks
    for (let i = 0; i < 96; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#DC143C',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        baseScale: 1
      });
    }

    // Ambient floating Blood Red & Dark Purple arena embers
    for (let i = 0; i < 36; i++) {
      const isPurple = i % 3 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: isPurple ? '#8A2BE2' : '#DC143C',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.emberGeo, mat);
      const angle = (i / 36) * Math.PI * 2;
      const r = 2.0 + (i % 5) * 1.1;
      mesh.position.set(Math.cos(angle) * r, (i % 7) * 0.5, Math.sin(angle) * r);
      this.group.add(mesh);
      this.embers.push({
        mesh,
        speedY: 0.35 + (i % 4) * 0.15,
        driftPhase: i * 0.7,
        radius: r
      });
    }

    scene.add(this.group);
  }

  public emitCombatSparks(ev: CombatEvent): void {
    const isGuardOrPurple =
      ev.type === 'BLOCK' || ev.type === 'ARMOR' || ev.type === 'COUNTER_HIT';
    const primaryColor = isGuardOrPurple ? '#8A2BE2' : '#DC143C';
    const secondaryColor =
      ev.type === 'COUNTER_HIT' || ev.type === 'WALL_SPLAT' || ev.type === 'KO'
        ? '#DC143C'
        : isGuardOrPurple
        ? '#5B0A91'
        : '#FF4554';

    const count =
      ev.type === 'KO' || ev.type === 'WALL_SPLAT' ? 28 : 16;

    this.spawnBurst(ev.position, count, primaryColor, secondaryColor);
  }

  public spawnBurst(
    origin: Vec3,
    count: number,
    colorA: string,
    colorB: string
  ): void {
    let spawned = 0;
    for (const s of this.sparks) {
      if (s.life > 0) continue;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI;
      const speed = 3.2 + Math.random() * 5.8;

      s.mesh.position.set(origin.x, origin.y, origin.z);
      s.vx = Math.cos(theta) * Math.cos(phi) * speed;
      s.vy = Math.sin(phi) * speed + 1.5;
      s.vz = Math.sin(theta) * Math.cos(phi) * speed;
      s.maxLife = 0.24 + Math.random() * 0.22;
      s.life = s.maxLife;
      s.baseScale = 0.8 + Math.random() * 1.1;
      s.mat.color.set(spawned % 2 === 0 ? colorA : colorB);
      s.mat.opacity = 1;
      s.mesh.visible = true;

      spawned++;
      if (spawned >= count) break;
    }
  }

  public update(dt: number, time: number): void {
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      s.vy -= 11.5 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(0.03, s.mesh.position.y + s.vy * dt);
      s.mesh.position.z += s.vz * dt;
      const ratio = s.life / s.maxLife;
      s.mat.opacity = ratio;
      s.mesh.scale.set(
        s.baseScale * ratio,
        s.baseScale * ratio * 1.9,
        s.baseScale * ratio
      );
      s.mesh.rotation.x += 12 * dt;
      s.mesh.rotation.y += 9 * dt;
    }

    for (const e of this.embers) {
      e.mesh.position.y += e.speedY * dt;
      e.mesh.position.x += Math.sin(time * 1.6 + e.driftPhase) * 0.25 * dt;
      if (e.mesh.position.y > 4.2) {
        e.mesh.position.y = 0.05;
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.sparkGeo.dispose();
    this.emberGeo.dispose();
    this.sparks.forEach((s) => s.mat.dispose());
    this.embers.forEach((e) => (e.mesh.material as THREE.Material).dispose());
  }
}
