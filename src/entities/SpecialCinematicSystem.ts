import * as THREE from 'three';
import type { FighterRuntime, SpecialCinematicState, Vec3 } from '../engine/types';

interface RockDebris {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  active: boolean;
}

export class SpecialCinematicSystem {
  private group = new THREE.Group();
  private craterGroup = new THREE.Group();
  private renderedCraterCount = 0;

  // Hulk Smash debris
  private rockDebris: RockDebris[] = [];
  private rockGeo = new THREE.DodecahedronGeometry(0.13, 0);
  private rockMat = new THREE.MeshStandardMaterial({
    color: '#2B2B30',
    roughness: 0.9,
    metalness: 0.1
  });

  // Ghost Rider chain + cyan soul silhouette
  private chainLinks: THREE.Mesh[] = [];
  private chainGroup = new THREE.Group();
  private soulMesh: THREE.Group;

  // Dr. Doom twin swirling emerald portals
  private portal1: THREE.Group;
  private portal2: THREE.Group;
  private snapSpark: THREE.Mesh;

  // Spider-Man target reticle + missile + explosion
  private reticleGroup: THREE.Group;
  private missileGroup: THREE.Group;
  private explosionSphere: THREE.Mesh;

  private lastCinematicId: string | null = null;
  private debrisTriggered = false;

  constructor(scene: THREE.Scene) {
    this.group.add(this.craterGroup);

    // 1. Hulk Smash Debris Pool
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(this.rockGeo, this.rockMat);
      m.visible = false;
      this.group.add(m);
      this.rockDebris.push({ mesh: m, vx: 0, vy: 0, vz: 0, active: false });
    }

    // 2. Ghost Rider Hellfire Chain & Soul Silhouette
    const linkGeo = new THREE.TorusGeometry(0.08, 0.025, 6, 10);
    const linkMat = new THREE.MeshBasicMaterial({ color: '#FF5500' });
    for (let i = 0; i < 18; i++) {
      const link = new THREE.Mesh(linkGeo, linkMat);
      this.chainGroup.add(link);
      this.chainLinks.push(link);
    }
    this.chainGroup.visible = false;
    this.group.add(this.chainGroup);

    this.soulMesh = new THREE.Group();
    const soulMat = new THREE.MeshBasicMaterial({
      color: '#EDE4FF',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), soulMat);
    sHead.position.y = 1.45;
    const sTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.85, 10), soulMat);
    sTorso.position.y = 0.9;
    const sArms = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.16), soulMat);
    sArms.position.y = 1.15;
    this.soulMesh.add(sHead, sTorso, sArms);
    this.soulMesh.visible = false;
    this.group.add(this.soulMesh);

    // 3. Dr. Doom Twin Portals & Snap Spark
    const buildPortal = (): THREE.Group => {
      const p = new THREE.Group();
      const ringOuter = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.075, 10, 28),
        new THREE.MeshBasicMaterial({ color: '#00FF7F' })
      );
      const ringInner = new THREE.Mesh(
        new THREE.TorusGeometry(0.65, 0.045, 8, 24),
        new THREE.MeshBasicMaterial({ color: '#80FFBF' })
      );
      const core = new THREE.Mesh(
        new THREE.CircleGeometry(0.88, 24),
        new THREE.MeshBasicMaterial({
          color: '#063D22',
          transparent: true,
          opacity: 0.82,
          side: THREE.DoubleSide
        })
      );
      p.add(core, ringOuter, ringInner);
      p.visible = false;
      return p;
    };
    this.portal1 = buildPortal();
    this.portal2 = buildPortal();
    this.group.add(this.portal1, this.portal2);

    this.snapSpark = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({
        color: '#00FF7F',
        blending: THREE.AdditiveBlending
      })
    );
    this.snapSpark.visible = false;
    this.group.add(this.snapSpark);

    // 4. Spider-Man Target Reticle, Missile, Explosion
    this.reticleGroup = new THREE.Group();
    const retOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 0.95, 32),
      new THREE.MeshBasicMaterial({ color: '#DC143C', side: THREE.DoubleSide })
    );
    const retInner = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 24),
      new THREE.MeshBasicMaterial({ color: '#8A2BE2', side: THREE.DoubleSide })
    );
    const crossH = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.06),
      new THREE.MeshBasicMaterial({ color: '#DC143C', side: THREE.DoubleSide })
    );
    const crossV = new THREE.Mesh(
      new THREE.PlaneGeometry(0.06, 2.1),
      new THREE.MeshBasicMaterial({ color: '#DC143C', side: THREE.DoubleSide })
    );
    this.reticleGroup.add(retOuter, retInner, crossH, crossV);
    this.reticleGroup.rotation.x = -Math.PI / 2;
    this.reticleGroup.visible = false;
    this.group.add(this.reticleGroup);

    this.missileGroup = new THREE.Group();
    const mBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 0.95, 10),
      new THREE.MeshStandardMaterial({ color: '#D4D4D8', metalness: 0.75, roughness: 0.25 })
    );
    const mNose = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.35, 10),
      new THREE.MeshBasicMaterial({ color: '#DC143C' })
    );
    mNose.position.y = -0.65;
    mNose.rotation.x = Math.PI;
    const mExhaust = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.7, 8),
      new THREE.MeshBasicMaterial({ color: '#FF6A00' })
    );
    mExhaust.position.y = 0.8;
    this.missileGroup.add(mBody, mNose, mExhaust);
    this.missileGroup.visible = false;
    this.group.add(this.missileGroup);

    this.explosionSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 18, 14),
      new THREE.MeshBasicMaterial({
        color: '#FF5500',
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending
      })
    );
    this.explosionSphere.visible = false;
    this.group.add(this.explosionSphere);

    scene.add(this.group);
  }

  public syncCraters(craters: Vec3[]): void {
    if (craters.length === 0 && this.renderedCraterCount > 0) {
      while (this.craterGroup.children.length > 0) {
        const child = this.craterGroup.children[0];
        this.craterGroup.remove(child);
      }
      this.renderedCraterCount = 0;
      return;
    }

    while (this.renderedCraterCount < craters.length) {
      const c = craters[this.renderedCraterCount];
      this.spawnCraterDecal(c);
      this.renderedCraterCount++;
    }
  }

  private spawnCraterDecal(pos: Vec3): void {
    const decal = new THREE.Group();
    decal.position.set(pos.x, 0.018, pos.z);

    const pit = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 16),
      new THREE.MeshBasicMaterial({
        color: '#070709',
        transparent: true,
        opacity: 0.92
      })
    );
    pit.rotation.x = -Math.PI / 2;
    decal.add(pit);

    const rim = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.38, 12),
      new THREE.MeshBasicMaterial({
        color: '#DC143C',
        transparent: true,
        opacity: 0.72
      })
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.004;
    decal.add(rim);

    // Jagged radial shatter cracks
    const crackMat = new THREE.MeshBasicMaterial({ color: '#27272D' });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + (i % 2) * 0.14;
      const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 1.9), crackMat);
      crack.rotation.x = -Math.PI / 2;
      crack.rotation.z = a;
      crack.position.set(Math.sin(a) * 0.95, 0.005, Math.cos(a) * 0.95);
      decal.add(crack);
    }

    this.craterGroup.add(decal);
  }

  private triggerRockDebris(origin: Vec3): void {
    for (let i = 0; i < this.rockDebris.length; i++) {
      const r = this.rockDebris[i];
      const angle = (i / this.rockDebris.length) * Math.PI * 2;
      const speed = 2.6 + (i % 5) * 0.9;
      r.mesh.position.set(origin.x, 0.2, origin.z);
      r.vx = Math.cos(angle) * speed;
      r.vy = 4.5 + (i % 4) * 1.4;
      r.vz = Math.sin(angle) * speed;
      r.active = true;
      r.mesh.visible = true;
    }
  }

  public update(
    cin: SpecialCinematicState | null,
    p1: FighterRuntime,
    p2: FighterRuntime,
    dt: number,
    time: number
  ): void {
    // Update falling rock debris
    for (const r of this.rockDebris) {
      if (!r.active) continue;
      r.vy -= 14.5 * dt;
      r.mesh.position.x += r.vx * dt;
      r.mesh.position.y += r.vy * dt;
      r.mesh.position.z += r.vz * dt;
      r.mesh.rotation.x += 6 * dt;
      r.mesh.rotation.z += 5 * dt;
      if (r.mesh.position.y < 0.05) {
        r.mesh.position.y = 0.05;
        r.active = false;
        r.mesh.visible = false;
      }
    }

    if (!cin || !cin.active) {
      this.chainGroup.visible = false;
      this.soulMesh.visible = false;
      this.portal1.visible = false;
      this.portal2.visible = false;
      this.snapSpark.visible = false;
      this.reticleGroup.visible = false;
      this.missileGroup.visible = false;
      this.explosionSphere.visible = false;
      this.lastCinematicId = null;
      this.debrisTriggered = false;
      return;
    }

    if (this.lastCinematicId !== `${cin.specialId}_${cin.attackerSlot}`) {
      this.lastCinematicId = `${cin.specialId}_${cin.attackerSlot}`;
      this.debrisTriggered = false;
    }

    const att = cin.attackerSlot === 0 ? p1 : p2;
    const def = cin.defenderSlot === 0 ? p1 : p2;
    const t = cin.tick / Math.max(1, cin.totalTicks);

    this.chainGroup.visible = false;
    this.soulMesh.visible = false;
    this.portal1.visible = false;
    this.portal2.visible = false;
    this.snapSpark.visible = false;
    this.reticleGroup.visible = false;
    this.missileGroup.visible = false;
    this.explosionSphere.visible = false;

    if (cin.specialId === 'hulk_smash') {
      if (cin.impactTriggered && !this.debrisTriggered) {
        this.debrisTriggered = true;
        this.triggerRockDebris({ x: def.x, y: 0, z: def.z });
      }
    } else if (cin.specialId === 'penance_chain') {
      this.chainGroup.visible = true;
      const start = att.limbPositions.rightHand;
      const end = { x: def.x, y: def.y + 0.95, z: def.z };
      for (let i = 0; i < this.chainLinks.length; i++) {
        const u = i / (this.chainLinks.length - 1);
        const link = this.chainLinks[i];
        link.position.set(
          THREE.MathUtils.lerp(start.x, end.x, u),
          THREE.MathUtils.lerp(start.y, end.y, u),
          THREE.MathUtils.lerp(start.z, end.z, u)
        );
        link.rotation.set(time * 8 + i, time * 6 + i * 0.4, 0);
      }

      if (t >= 0.56) {
        this.soulMesh.visible = true;
        const soulRise = Math.min(1, (t - 0.56) / 0.35);
        this.soulMesh.position.set(def.x, def.y + soulRise * 1.45, def.z);
        this.soulMesh.rotation.y = def.facingAngle + time * 2.5;
      }
    } else if (cin.specialId === 'latverian_rift') {
      if (t < 0.25) {
        this.snapSpark.visible = true;
        const hand = att.limbPositions.rightHand;
        this.snapSpark.position.set(hand.x, hand.y + 0.15, hand.z);
        this.snapSpark.scale.setScalar(1 + Math.sin(time * 28) * 0.4);
        this.snapSpark.rotation.y = time * 12;
      }
      if (t >= 0.18 && t <= 0.65) {
        this.portal1.visible = true;
        this.portal1.position.set(cin.targetPos.x, 0.18, cin.targetPos.z);
        this.portal1.rotation.x = -Math.PI / 2;
        this.portal1.rotation.z = time * 5.5;
        const sc = Math.min(1.15, (t - 0.18) * 6);
        this.portal1.scale.setScalar(sc);
      }
      if (t >= 0.52) {
        this.portal2.visible = true;
        this.portal2.position.set(cin.targetPos.x, 3.3, cin.targetPos.z);
        this.portal2.rotation.x = Math.PI / 2;
        this.portal2.rotation.z = -time * 6.5;
        this.portal2.scale.setScalar(1.2);
      }
    } else if (cin.specialId === 'airstrike_lockon') {
      if (t >= 0.12 && t <= 0.68) {
        this.reticleGroup.visible = true;
        this.reticleGroup.position.set(def.x, 0.04, def.z);
        this.reticleGroup.rotation.z = time * 4.5;
        const pulse = 1 + Math.sin(time * 18) * 0.12;
        this.reticleGroup.scale.setScalar(pulse);
      }
      if (t >= 0.28 && t < 0.6) {
        const dropT = (t - 0.28) / 0.32;
        this.missileGroup.visible = true;
        this.missileGroup.position.set(
          def.x,
          THREE.MathUtils.lerp(13.5, 0.7, dropT),
          def.z
        );
      }
      if (t >= 0.6 && t <= 0.95) {
        const expT = (t - 0.6) / 0.35;
        this.explosionSphere.visible = true;
        this.explosionSphere.position.set(def.x, 0.9, def.z);
        this.explosionSphere.scale.setScalar(0.8 + expT * 2.4);
        (this.explosionSphere.material as THREE.MeshBasicMaterial).opacity =
          Math.max(0, 0.9 * (1 - expT));
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.rockGeo.dispose();
    this.rockMat.dispose();
  }
}
