import * as THREE from 'three';
import type { StageConfig } from '../configs/stages/schema';

export interface BuiltStage {
  group: THREE.Group;
  update: (time: number) => void;
  dispose: () => void;
}

export function buildStage(config: StageConfig, scene: THREE.Scene): BuiltStage {
  const v = config.visuals;
  const group = new THREE.Group();

  scene.background = new THREE.Color(v.fogColor);
  scene.fog = new THREE.FogExp2(v.fogColor, v.fogDensity);

  // Ambient + Key + Rim lighting strictly within Obsidian / Blood Red / Dark Purple palette
  const ambient = new THREE.AmbientLight(v.ambientColor, v.ambientIntensity);
  group.add(ambient);

  const keyLight = new THREE.DirectionalLight('#FFE4E8', 1.35);
  keyLight.position.set(4, 9, 6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 26;
  const sc = 8;
  keyLight.shadow.camera.left = -sc;
  keyLight.shadow.camera.right = sc;
  keyLight.shadow.camera.top = sc;
  keyLight.shadow.camera.bottom = -sc;
  group.add(keyLight);

  const redRim = new THREE.PointLight(v.accentColor, 18, 20, 1.5);
  redRim.position.set(-4.5, 3.2, -3.5);
  group.add(redRim);

  const blueRim = new THREE.PointLight(v.secondaryGlowColor, 18, 20, 1.5);
  blueRim.position.set(4.5, 3.4, -3.2);
  group.add(blueRim);

  const animatedFlames: THREE.Mesh[] = [];
  const animatedLights: THREE.PointLight[] = [];
  const magmaMats: THREE.MeshBasicMaterial[] = [];
  const mistLayers: THREE.Mesh[] = [];

  if (v.architecture === 'underground_cage') {
    const r = config.bounds.radius ?? 6.5;

    // Circular dark gunmetal/obsidian steel platform
    const steelFloorMat = new THREE.MeshStandardMaterial({
      color: v.floorColor,
      roughness: 0.42,
      metalness: 0.72
    });
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.5, r + 0.75, 0.7, 48),
      steelFloorMat
    );
    floor.position.y = -0.35;
    floor.receiveShadow = true;
    group.add(floor);

    // Concentric glowing crimson center rings
    const crimsonGlowMat = new THREE.MeshBasicMaterial({
      color: v.accentColor,
      transparent: true,
      opacity: 0.85
    });
    magmaMats.push(crimsonGlowMat);

    for (const [innerR, outerR] of [
      [1.1, 1.2],
      [2.15, 2.26],
      [r - 0.16, r - 0.05]
    ]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(innerR, outerR, 48),
        crimsonGlowMat
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.011;
      group.add(ring);
    }

    // Glowing blood-red hexagonal grid panels around outer floor
    const hexGeo = new THREE.RingGeometry(0.46, 0.53, 6);
    for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
      const ringRad = ringIdx === 0 ? 3.65 : 5.05;
      const count = ringIdx === 0 ? 12 : 18;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + ringIdx * 0.17;
        const hex = new THREE.Mesh(hexGeo, crimsonGlowMat);
        hex.rotation.x = -Math.PI / 2;
        hex.rotation.z = a;
        hex.position.set(Math.cos(a) * ringRad, 0.01, Math.sin(a) * ringRad);
        group.add(hex);
      }
    }

    // Perimeter industrial barricades, dark purple pillar accents & red V-chevron laser barriers
    const barricadeMat = new THREE.MeshStandardMaterial({
      color: v.wallColor,
      roughness: 0.5,
      metalness: 0.78
    });
    const pillarPurpleMat = new THREE.MeshBasicMaterial({
      color: '#8A2BE2'
    });
    const laserMat = new THREE.MeshBasicMaterial({
      color: v.accentColor,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide
    });
    magmaMats.push(laserMat);

    const segCount = Math.max(8, v.pillarCount || 12);
    for (let i = 0; i < segCount; i++) {
      const a = (i / segCount) * Math.PI * 2;
      const nextA = ((i + 1) / segCount) * Math.PI * 2;
      const px = Math.cos(a) * (r + 0.25);
      const pz = Math.sin(a) * (r + 0.25);
      const nx = Math.cos(nextA) * (r + 0.25);
      const nz = Math.sin(nextA) * (r + 0.25);

      // Pillar with dark purple vertical strip
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 2.75, 0.38),
        barricadeMat
      );
      pillar.position.set(px, 1.38, pz);
      pillar.lookAt(0, 1.38, 0);
      group.add(pillar);

      const accentStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 2.45, 0.42),
        pillarPurpleMat
      );
      accentStrip.position.set(px, 1.38, pz);
      accentStrip.lookAt(0, 1.38, 0);
      group.add(accentStrip);

      // Low industrial barricade wall + glowing red V-shaped chevron laser barrier
      const midX = (px + nx) * 0.5;
      const midZ = (pz + nz) * 0.5;
      const segLen = Math.hypot(nx - px, nz - pz);

      const lowWall = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, 0.78, 0.24),
        barricadeMat
      );
      lowWall.position.set(midX, 0.39, midZ);
      lowWall.lookAt(0, 0.39, 0);
      group.add(lowWall);

      // V-chevron laser bars mounted above barricade
      const chevronHolder = new THREE.Group();
      chevronHolder.position.set(midX, 1.35, midZ);
      chevronHolder.lookAt(0, 1.35, 0);

      for (const s of [-1, 1]) {
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(segLen * 0.56, 0.065, 0.045),
          laserMat
        );
        beam.position.set(s * segLen * 0.22, 0.02, 0);
        beam.rotation.z = s * 0.46;
        chevronHolder.add(beam);
      }
      const topRail = new THREE.Mesh(
        new THREE.BoxGeometry(segLen * 0.96, 0.06, 0.08),
        barricadeMat
      );
      topRail.position.y = 0.55;
      chevronHolder.add(topRail);
      group.add(chevronHolder);
    }

    // Overhead curved steel truss arches & rigging
    const trussMat = new THREE.MeshStandardMaterial({
      color: '#20242E',
      roughness: 0.45,
      metalness: 0.85
    });
    for (let i = 0; i < 3; i++) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(r + 0.8, 0.16, 8, 36, Math.PI),
        trussMat
      );
      arch.position.y = 2.6;
      arch.rotation.y = (i * Math.PI) / 3;
      group.add(arch);
    }
    const overheadRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.4, 0.14, 8, 32),
      trussMat
    );
    overheadRing.rotation.x = Math.PI / 2;
    overheadRing.position.y = 7.4;
    group.add(overheadRing);

    // Downward volumetric white/violet stadium spotlights & crimson backlights
    const spotConeMat = new THREE.MeshBasicMaterial({
      color: '#E5D4FF',
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const spotPositions: [number, number][] = [
      [-3.2, -1.8],
      [0, -2.4],
      [3.2, -1.8],
      [0, 1.8]
    ];
    for (const [sx, sz] of spotPositions) {
      const cone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 1.85, 7.2, 16, 1, true),
        spotConeMat
      );
      cone.position.set(sx, 3.65, sz);
      group.add(cone);

      const pt = new THREE.PointLight('#F0E6FF', 6.0, 11, 1.6);
      pt.position.set(sx, 5.8, sz);
      group.add(pt);
      animatedLights.push(pt);
    }

    const crimsonBack = new THREE.PointLight(v.accentColor, 14, 18, 1.5);
    crimsonBack.position.set(0, 2.2, -r * 0.78);
    group.add(crimsonBack);

    // Low-lying drifting ground mist / fog layer
    for (let i = 0; i < 2; i++) {
      const mistMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? '#241038' : '#261018',
        transparent: true,
        opacity: 0.16,
        depthWrite: false
      });
      const mist = new THREE.Mesh(
        new THREE.CircleGeometry(r - 0.1, 32),
        mistMat
      );
      mist.rotation.x = -Math.PI / 2;
      mist.position.y = 0.07 + i * 0.09;
      group.add(mist);
      mistLayers.push(mist);
    }
  } else if (v.architecture === 'temple_octagon') {
    const r = config.bounds.radius ?? 6.4;

    // Main black-stone octagonal arena floor
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#111115',
      roughness: 0.72,
      metalness: 0.35
    });
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.4, r + 0.65, 0.6, 8),
      floorMat
    );
    floor.position.y = -0.3;
    floor.rotation.y = Math.PI / 8;
    floor.receiveShadow = true;
    group.add(floor);

    // Blood-red magma floor cracks & inner summoning ring
    const crackMat = new THREE.MeshBasicMaterial({
      color: v.accentColor,
      transparent: true,
      opacity: 0.85
    });
    magmaMats.push(crackMat);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.24, 8),
      crackMat
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.rotation.z = Math.PI / 8;
    innerRing.position.y = 0.012;
    group.add(innerRing);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.35, r - 0.18, 8),
      crackMat
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.rotation.z = Math.PI / 8;
    outerRing.position.y = 0.012;
    group.add(outerRing);

    // Radial magma fissures
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const fissure = new THREE.Mesh(
        new THREE.PlaneGeometry(0.08, r - 1.2),
        crackMat
      );
      fissure.rotation.x = -Math.PI / 2;
      fissure.rotation.z = -angle;
      fissure.position.set(
        Math.sin(angle) * (r * 0.5),
        0.011,
        Math.cos(angle) * (r * 0.5)
      );
      group.add(fissure);
    }

    // Octagonal perimeter low walls & 8 spirit-torch pillars
    const stoneMat = new THREE.MeshStandardMaterial({
      color: v.wallColor,
      roughness: 0.8,
      metalness: 0.25
    });
    const torchGlowMat = new THREE.MeshBasicMaterial({
      color: v.torchColor
    });

    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * (r + 0.35);
      const pz = Math.sin(a) * (r + 0.35);

      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 3.8, 0.75),
        stoneMat
      );
      pillar.position.set(px, 1.9, pz);
      pillar.castShadow = true;
      group.add(pillar);

      // Neon kingfisher-blue spirit torch flame
      const flame = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        torchGlowMat
      );
      flame.position.set(px, 4.05, pz);
      flame.scale.set(0.85, 1.65, 0.85);
      group.add(flame);
      animatedFlames.push(flame);

      if (i % 2 === 0) {
        const pt = new THREE.PointLight(v.torchColor, 6.5, 9, 1.8);
        pt.position.set(px * 0.9, 3.7, pz * 0.9);
        group.add(pt);
        animatedLights.push(pt);
      }

      // Wall segments between pillars
      const nextA = ((i + 1) * Math.PI) / 4 + Math.PI / 8;
      const nx = Math.cos(nextA) * (r + 0.35);
      const nz = Math.sin(nextA) * (r + 0.35);
      const midX = (px + nx) * 0.5;
      const midZ = (pz + nz) * 0.5;
      const segLen = Math.hypot(nx - px, nz - pz);

      const wallSeg = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, 1.05, 0.35),
        stoneMat
      );
      wallSeg.position.set(midX, 0.52, midZ);
      wallSeg.lookAt(0, 0.52, 0);
      group.add(wallSeg);
    }

    // Distant obsidian spires in the void
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      const dist = 14 + (i % 3) * 3;
      const spireH = 8 + (i % 4) * 3.5;
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(1.3, spireH, 5),
        stoneMat
      );
      spire.position.set(Math.cos(a) * dist, spireH * 0.35 - 2, Math.sin(a) * dist);
      group.add(spire);
    }
  } else {
    // Abyssal Catacomb (Rectangular gothic iron-gated arena)
    const hw = config.bounds.halfWidth ?? 6.6;
    const hd = config.bounds.halfDepth ?? 4.4;

    const floorMat = new THREE.MeshStandardMaterial({
      color: '#101217',
      roughness: 0.78,
      metalness: 0.38
    });
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(hw * 2 + 1.2, 0.6, hd * 2 + 1.2),
      floorMat
    );
    floor.position.y = -0.3;
    floor.receiveShadow = true;
    group.add(floor);

    // Blood-red perimeter trim & floor center crest
    const trimMat = new THREE.MeshBasicMaterial({
      color: v.accentColor,
      transparent: true,
      opacity: 0.8
    });
    magmaMats.push(trimMat);

    const centerCrest = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 1.88, 4),
      trimMat
    );
    centerCrest.rotation.x = -Math.PI / 2;
    centerCrest.position.y = 0.012;
    group.add(centerCrest);

    const ironMat = new THREE.MeshStandardMaterial({
      color: '#181A20',
      roughness: 0.45,
      metalness: 0.85
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: v.wallColor,
      roughness: 0.85,
      metalness: 0.2
    });

    // Iron gate bars along back (-Z), left (-X), right (+X)
    const addIronBars = (
      startX: number,
      startZ: number,
      endX: number,
      endZ: number,
      count: number
    ): void => {
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const bx = THREE.MathUtils.lerp(startX, endX, t);
        const bz = THREE.MathUtils.lerp(startZ, endZ, t);
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 3.6, 6),
          ironMat
        );
        bar.position.set(bx, 1.8, bz);
        group.add(bar);
      }
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(
          Math.abs(endX - startX) + 0.2,
          0.16,
          Math.abs(endZ - startZ) + 0.2
        ),
        ironMat
      );
      rail.position.set((startX + endX) * 0.5, 3.4, (startZ + endZ) * 0.5);
      group.add(rail);
    };

    addIronBars(-hw, -hd, hw, -hd, 18);
    addIronBars(-hw, -hd, -hw, hd, 12);
    addIronBars(hw, -hd, hw, hd, 12);

    // Corner gothic stone pillars + blood-red braziers
    const brazierGlowMat = new THREE.MeshBasicMaterial({ color: v.brazierColor });
    const corners: [number, number][] = [
      [-hw - 0.15, -hd - 0.15],
      [hw + 0.15, -hd - 0.15],
      [-hw - 0.15, hd + 0.15],
      [hw + 0.15, hd + 0.15]
    ];

    for (const [cx, cz] of corners) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.4, 0.7), stoneMat);
      col.position.set(cx, 2.2, cz);
      group.add(col);

      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.2, 0.35, 8),
        ironMat
      );
      bowl.position.set(cx * 0.88, 1.15, cz * 0.88);
      group.add(bowl);

      const fire = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.26, 0),
        brazierGlowMat
      );
      fire.position.set(cx * 0.88, 1.5, cz * 0.88);
      fire.scale.set(0.9, 1.6, 0.9);
      group.add(fire);
      animatedFlames.push(fire);

      const bLight = new THREE.PointLight(v.brazierColor, 7, 10, 1.8);
      bLight.position.set(cx * 0.88, 1.85, cz * 0.88);
      group.add(bLight);
      animatedLights.push(bLight);
    }

    // Neon kingfisher-blue moonlight shafts cutting down into the arena
    const beamMat = new THREE.MeshBasicMaterial({
      color: v.secondaryGlowColor,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    for (let i = -1; i <= 1; i++) {
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 1.85, 9, 16, 1, true),
        beamMat
      );
      beam.position.set(i * 3.8, 4.4, -1.6);
      beam.rotation.z = -0.18;
      group.add(beam);
    }
  }

  scene.add(group);

  const update = (time: number): void => {
    for (let i = 0; i < animatedFlames.length; i++) {
      const fl = animatedFlames[i];
      const flicker = 1 + Math.sin(time * 9 + i * 1.7) * 0.16;
      fl.scale.y = 1.6 * flicker;
      fl.rotation.y = time * 1.8 + i;
    }
    for (let i = 0; i < animatedLights.length; i++) {
      animatedLights[i].intensity = 6.5 + Math.sin(time * 8.5 + i * 2.1) * 1.4;
    }
    for (const m of magmaMats) {
      m.opacity = 0.65 + Math.sin(time * 2.6) * 0.22;
    }
    for (let i = 0; i < mistLayers.length; i++) {
      mistLayers[i].position.x = Math.sin(time * (0.45 + i * 0.2)) * 0.45;
      mistLayers[i].position.z = Math.cos(time * (0.35 + i * 0.15)) * 0.35;
    }
  };

  const dispose = (): void => {
    scene.remove(group);
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return { group, update, dispose };
}
