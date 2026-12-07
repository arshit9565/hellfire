import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { FighterConfig } from '../configs/fighters/schema';
import type { FighterRuntime } from '../engine/types';

export interface ArticulatedFighter {
  root: THREE.Group;
  proceduralRoot: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  capeGroup: THREE.Group | null;
  auraRing: THREE.Mesh;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  updatePose: (runtime: FighterRuntime, time: number) => void;
  dispose: () => void;
}

export function buildFighterMesh(
  config: FighterConfig,
  slot: 0 | 1
): ArticulatedFighter {
  const v = config.visuals;
  const h = v.heightScale;
  const t = v.limbThickness;
  const sw = v.shoulderWidth;

  const root = new THREE.Group();
  const proceduralRoot = new THREE.Group();
  root.add(proceduralRoot);

  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];

  const primaryMat = new THREE.MeshStandardMaterial({
    color: v.primaryColor,
    roughness: 0.46,
    metalness: v.archetypeStyle === 'dr_doom' ? 0.72 : 0.35
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: v.secondaryColor,
    roughness: 0.44,
    metalness: v.archetypeStyle === 'dr_doom' ? 0.55 : 0.38
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: v.accentColor,
    emissive: new THREE.Color(v.accentColor),
    emissiveIntensity:
      v.archetypeStyle === 'ghost_rider' ? 1.4 : v.archetypeStyle === 'hulk' ? 0.08 : 0.35,
    roughness: 0.35,
    metalness: 0.4
  });
  emissiveMaterials.push(accentMat);

  const skinMat = new THREE.MeshStandardMaterial({
    color: v.skinColor,
    roughness: 0.62,
    metalness: v.archetypeStyle === 'dr_doom' ? 0.75 : 0.12
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: v.eyeColor,
    emissive: new THREE.Color(v.eyeColor),
    emissiveIntensity: v.archetypeStyle === 'spider_man' ? 1.3 : 2.3,
    roughness: 0.1
  });
  emissiveMaterials.push(eyeMat);

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#A1A6B3',
    roughness: 0.25,
    metalness: 0.9
  });

  const slotColor = slot === 0 ? '#C8001E' : '#8A2BE2';
  const auraMat = new THREE.MeshBasicMaterial({
    color: slotColor,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide
  });

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.58, 32),
    auraMat
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.02;
  root.add(auraRing);

  // Pelvis
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.92 * h, 0);
  proceduralRoot.add(pelvis);

  const pelvisMesh = new THREE.Mesh(
    new THREE.BoxGeometry(sw * 0.72, 0.2 * h, v.chestDepth * 0.85),
    v.archetypeStyle === 'hulk' || v.archetypeStyle === 'spider_man'
      ? secondaryMat
      : primaryMat
  );
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  // Belt / Waist
  const beltColorMat =
    v.archetypeStyle === 'spider_man'
      ? primaryMat
      : v.archetypeStyle === 'hulk'
      ? secondaryMat
      : accentMat;
  const beltMesh = new THREE.Mesh(
    new THREE.BoxGeometry(sw * 0.76, 0.08 * h, v.chestDepth * 0.92),
    beltColorMat
  );
  beltMesh.position.y = 0.08 * h;
  pelvis.add(beltMesh);

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.12 * h, 0);
  pelvis.add(torso);

  const chestMesh = new THREE.Mesh(
    new THREE.BoxGeometry(sw * 0.94, 0.48 * h, v.chestDepth),
    v.archetypeStyle === 'juggernaut' || v.archetypeStyle === 'dr_doom'
      ? secondaryMat
      : primaryMat
  );
  chestMesh.position.y = 0.24 * h;
  chestMesh.castShadow = true;
  torso.add(chestMesh);

  // Character-specific torso details
  if (v.archetypeStyle === 'hulk') {
    // Massive traps & pectoral bulk
    const pecs = new THREE.Mesh(
      new THREE.BoxGeometry(sw * 0.96, 0.24 * h, v.chestDepth * 1.12),
      primaryMat
    );
    pecs.position.set(0, 0.34 * h, 0.03);
    torso.add(pecs);
  } else if (v.archetypeStyle === 'ghost_rider') {
    // Biker jacket lapels & silver spikes + glowing torso chain bandolier
    const lapelMat = new THREE.MeshStandardMaterial({
      color: '#1C1D24',
      roughness: 0.35,
      metalness: 0.5
    });
    const lapelL = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.42 * h, v.chestDepth + 0.03),
      lapelMat
    );
    lapelL.position.set(0.11, 0.24 * h, 0.01);
    lapelL.rotation.z = 0.22;
    torso.add(lapelL);

    const lapelR = lapelL.clone();
    lapelR.position.set(-0.11, 0.24 * h, 0.01);
    lapelR.rotation.z = -0.22;
    torso.add(lapelR);

    if (v.props.hellfireChains) {
      const chainRing = new THREE.Mesh(
        new THREE.TorusGeometry(sw * 0.48, 0.024, 6, 18),
        accentMat
      );
      chainRing.position.set(0, 0.24 * h, 0);
      chainRing.rotation.set(Math.PI / 2.2, 0.55, 0);
      torso.add(chainRing);
    }
  } else if (v.archetypeStyle === 'dr_doom') {
    // Gunmetal chest armor plate & twin golden/steel cloak clasps
    const chestArmor = new THREE.Mesh(
      new THREE.BoxGeometry(sw * 0.86, 0.36 * h, v.chestDepth + 0.05),
      primaryMat
    );
    chestArmor.position.y = 0.28 * h;
    torso.add(chestArmor);

    for (const s of [-1, 1]) {
      const clasp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12),
        steelMat
      );
      clasp.rotation.x = Math.PI / 2;
      clasp.position.set(s * sw * 0.34, 0.42 * h, v.chestDepth * 0.56);
      torso.add(clasp);
    }
  } else if (v.archetypeStyle === 'spider_man') {
    // Dark navy side panels & raised black chest spider emblem
    const sideNavyL = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.44 * h, v.chestDepth * 0.96),
      secondaryMat
    );
    sideNavyL.position.set(sw * 0.41, 0.24 * h, 0);
    torso.add(sideNavyL);

    const sideNavyR = sideNavyL.clone();
    sideNavyR.position.set(-sw * 0.41, 0.24 * h, 0);
    torso.add(sideNavyR);

    if (v.props.chestSpider) {
      const spiderGroup = new THREE.Group();
      spiderGroup.position.set(0, 0.3 * h, v.chestDepth * 0.52);
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.042, 8, 8),
        accentMat
      );
      body.scale.set(0.8, 1.4, 0.4);
      spiderGroup.add(body);
      for (let i = 0; i < 4; i++) {
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.018), accentMat);
        legL.position.set(0.06, (i - 1.5) * 0.03, 0);
        legL.rotation.z = (i - 1.5) * 0.35;
        spiderGroup.add(legL);
        const legR = legL.clone();
        legR.position.x = -0.06;
        legR.rotation.z = -legL.rotation.z;
        spiderGroup.add(legR);
      }
      torso.add(spiderGroup);
    }
  } else if (v.archetypeStyle === 'striker') {
    const lapelL = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.44 * h, v.chestDepth + 0.03),
      accentMat
    );
    lapelL.position.set(0.09, 0.24 * h, 0);
    lapelL.rotation.z = 0.18;
    torso.add(lapelL);

    const lapelR = lapelL.clone();
    lapelR.position.set(-0.09, 0.24 * h, 0);
    lapelR.rotation.z = -0.18;
    torso.add(lapelR);
  } else {
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(sw * 0.88, 0.34 * h, v.chestDepth + 0.06),
      primaryMat
    );
    plate.position.y = 0.27 * h;
    torso.add(plate);
  }

  if (v.props.chestRune) {
    const rune = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.09 * h, 0),
      eyeMat
    );
    rune.position.set(0, 0.28 * h, v.chestDepth * 0.54);
    rune.scale.set(0.85, 1.3, 0.4);
    torso.add(rune);
  }

  // Cape
  let capeGroup: THREE.Group | null = null;
  if (v.props.cape) {
    capeGroup = new THREE.Group();
    capeGroup.position.set(0, 0.46 * h, -v.chestDepth * 0.52);
    const capeMat = new THREE.MeshStandardMaterial({
      color: v.archetypeStyle === 'dr_doom' ? v.secondaryColor : v.accentColor,
      roughness: 0.72,
      side: THREE.DoubleSide
    });
    const capeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(sw * 1.02, 1.08 * h, 0.03),
      capeMat
    );
    capeMesh.position.y = -0.54 * h;
    capeMesh.castShadow = true;
    capeGroup.add(capeMesh);
    torso.add(capeGroup);
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.54 * h, 0);
  torso.add(head);

  const headMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.24 * h, 0.27 * h, 0.25 * h),
    v.archetypeStyle === 'juggernaut' || v.archetypeStyle === 'spider_man'
      ? primaryMat
      : skinMat
  );
  headMesh.position.y = 0.14 * h;
  headMesh.castShadow = true;
  head.add(headMesh);

  // Head accessories & eyes
  const skullFlames: THREE.Mesh[] = [];
  if (v.archetypeStyle === 'hulk') {
    // Dark tousled hair + heavy brow
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(0.26 * h, 0.09 * h, 0.27 * h),
      new THREE.MeshStandardMaterial({ color: '#141714', roughness: 0.9 })
    );
    hair.position.set(0, 0.26 * h, -0.01);
    head.add(hair);
  }

  if (v.archetypeStyle === 'ghost_rider' && v.props.skullFlames) {
    // Jawline & dark sockets + fiery orange-red flame crown
    const socketMat = new THREE.MeshBasicMaterial({ color: '#09090B' });
    for (const s of [-1, 1]) {
      const socket = new THREE.Mesh(
        new THREE.BoxGeometry(0.065 * h, 0.05 * h, 0.03),
        socketMat
      );
      socket.position.set(s * 0.055 * h, 0.16 * h, 0.122 * h);
      head.add(socket);
    }
    const flameMat = new THREE.MeshBasicMaterial({ color: '#FF5500' });
    for (let i = 0; i < 6; i++) {
      const fMesh = new THREE.Mesh(
        new THREE.ConeGeometry(0.055 * h, 0.22 * h, 5),
        flameMat
      );
      fMesh.position.set(
        (i - 2.5) * 0.038 * h,
        0.32 * h + (i % 2) * 0.04,
        ((i % 3) - 1) * 0.04 * h
      );
      head.add(fMesh);
      skullFlames.push(fMesh);
    }
  }

  if (v.props.hoodedCloak) {
    const hoodMat = new THREE.MeshStandardMaterial({
      color: v.secondaryColor,
      roughness: 0.72,
      side: THREE.DoubleSide
    });
    const hoodTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.32 * h, 0.32 * h, 0.31 * h),
      hoodMat
    );
    hoodTop.position.set(0, 0.16 * h, -0.03 * h);
    head.add(hoodTop);
  }

  if (v.props.doomMask) {
    const maskFace = new THREE.Mesh(
      new THREE.BoxGeometry(0.22 * h, 0.22 * h, 0.04),
      primaryMat
    );
    maskFace.position.set(0, 0.14 * h, 0.12 * h);
    head.add(maskFace);
  }

  // Eyes (Spider-Man has larger angular white lenses with black rim)
  if (v.archetypeStyle === 'spider_man') {
    const rimMat = new THREE.MeshBasicMaterial({ color: '#09090B' });
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(0.082 * h, 0.05 * h, 0.025),
        rimMat
      );
      rim.position.set(s * 0.058 * h, 0.16 * h, 0.125 * h);
      rim.rotation.z = s * 0.28;
      head.add(rim);

      const lens = new THREE.Mesh(
        new THREE.BoxGeometry(0.064 * h, 0.034 * h, 0.03),
        eyeMat
      );
      lens.position.set(s * 0.058 * h, 0.16 * h, 0.129 * h);
      lens.rotation.z = s * 0.28;
      head.add(lens);
    }
  } else {
    const eyeGeo = new THREE.BoxGeometry(0.055 * h, 0.024 * h, 0.03);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(0.055 * h, 0.16 * h, 0.132 * h);
    eyeL.rotation.z = 0.16;
    head.add(eyeL);

    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(-0.055 * h, 0.16 * h, 0.132 * h);
    eyeR.rotation.z = -0.16;
    head.add(eyeR);
  }

  if (v.props.horns) {
    const hs = v.props.hornSize ?? 0.7;
    const hornGeo = new THREE.ConeGeometry(0.045 * hs, 0.28 * hs, 6);
    const hornMat = v.archetypeStyle === 'juggernaut' ? accentMat : secondaryMat;
    const hornL = new THREE.Mesh(hornGeo, hornMat);
    hornL.position.set(0.11 * h, 0.28 * h, 0.02);
    hornL.rotation.set(0.35, 0, -0.45);
    head.add(hornL);

    const hornR = new THREE.Mesh(hornGeo, hornMat);
    hornR.position.set(-0.11 * h, 0.28 * h, 0.02);
    hornR.rotation.set(0.35, 0, 0.45);
    head.add(hornR);
  }

  if (v.props.headband) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.26 * h, 0.05 * h, 0.27 * h),
      accentMat
    );
    band.position.y = 0.21 * h;
    head.add(band);
  }

  // Arms
  const buildArm = (side: 1 | -1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (sw * 0.54), 0.44 * h, 0);
    torso.add(shoulder);

    const pauldronMat =
      v.archetypeStyle === 'hulk'
        ? primaryMat
        : v.archetypeStyle === 'dr_doom'
        ? secondaryMat
        : v.archetypeStyle === 'spider_man'
        ? primaryMat
        : v.archetypeStyle === 'juggernaut'
        ? primaryMat
        : secondaryMat;

    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(t * 1.15, 10, 10),
      pauldronMat
    );
    shoulder.add(pauldron);

    if (v.props.shoulderSpikes || v.props.bikerSpikes) {
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.045, 0.18, 6),
        v.props.bikerSpikes ? steelMat : accentMat
      );
      spike.position.set(side * 0.08, 0.13, 0);
      spike.rotation.z = -side * 0.5;
      shoulder.add(spike);
    }

    const upperArmMat =
      v.archetypeStyle === 'spider_man'
        ? secondaryMat
        : v.archetypeStyle === 'dr_doom'
        ? primaryMat
        : v.archetypeStyle === 'ghost_rider'
        ? primaryMat
        : skinMat;

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(t * 0.8, t * 0.72, 0.3 * h, 8),
      upperArmMat
    );
    upperArm.position.y = -0.15 * h;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3 * h, 0);
    shoulder.add(elbow);

    const forearmMat =
      v.props.flameGauntlets
        ? accentMat
        : v.archetypeStyle === 'spider_man'
        ? primaryMat
        : v.archetypeStyle === 'hulk'
        ? skinMat
        : primaryMat;

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(t * 0.76, t * 0.68, 0.28 * h, 8),
      forearmMat
    );
    forearm.position.y = -0.14 * h;
    forearm.castShadow = true;
    elbow.add(forearm);

    if (v.props.hellfireChains) {
      const chainWrap = new THREE.Mesh(
        new THREE.TorusGeometry(t * 0.88, 0.022, 6, 12),
        accentMat
      );
      chainWrap.rotation.x = Math.PI / 2;
      chainWrap.position.y = -0.18 * h;
      elbow.add(chainWrap);
    }

    if (v.props.webShooters) {
      const shooter = new THREE.Mesh(
        new THREE.BoxGeometry(t * 1.45, 0.06, t * 1.45),
        steelMat
      );
      shooter.position.y = -0.22 * h;
      elbow.add(shooter);
    }

    const fistMat =
      v.props.flameGauntlets
        ? accentMat
        : v.archetypeStyle === 'hulk'
        ? skinMat
        : v.archetypeStyle === 'spider_man'
        ? primaryMat
        : secondaryMat;

    const fist = new THREE.Mesh(
      new THREE.BoxGeometry(t * 1.55, t * 1.55, t * 1.65),
      fistMat
    );
    fist.position.y = -0.3 * h;
    fist.castShadow = true;
    elbow.add(fist);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // Legs
  const buildLeg = (side: 1 | -1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * (sw * 0.26), -0.08 * h, 0);
    pelvis.add(hip);

    const thighMat =
      v.archetypeStyle === 'hulk' || v.archetypeStyle === 'spider_man'
        ? secondaryMat
        : primaryMat;

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(t * 0.98, t * 0.84, 0.42 * h, 8),
      thighMat
    );
    thigh.position.y = -0.21 * h;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42 * h, 0);
    hip.add(knee);

    const shinMat =
      v.archetypeStyle === 'hulk'
        ? skinMat
        : v.archetypeStyle === 'spider_man'
        ? primaryMat
        : secondaryMat;

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(t * 0.82, t * 0.68, 0.4 * h, 8),
      shinMat
    );
    shin.position.y = -0.2 * h;
    shin.castShadow = true;
    knee.add(shin);

    if (v.props.tornPants) {
      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(t * 0.92, t * 1.02, 0.14 * h, 6),
        secondaryMat
      );
      cuff.position.y = -0.06 * h;
      knee.add(cuff);
    }

    const footMat =
      v.archetypeStyle === 'hulk'
        ? skinMat
        : v.archetypeStyle === 'spider_man'
        ? primaryMat
        : v.archetypeStyle === 'dr_doom'
        ? primaryMat
        : accentMat;

    const greave = new THREE.Mesh(
      new THREE.BoxGeometry(t * 1.35, 0.14 * h, t * 2.2),
      footMat
    );
    greave.position.set(0, -0.41 * h, t * 0.45);
    greave.castShadow = true;
    knee.add(greave);

    return { hip, knee };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // Optional GLB override
  if (v.glbModelPath) {
    const loader = new GLTFLoader();
    loader.load(
      v.glbModelPath,
      (gltf) => {
        proceduralRoot.visible = false;
        const model = gltf.scene;
        model.scale.setScalar(h);
        root.add(model);
      },
      undefined,
      () => {
        proceduralRoot.visible = true;
      }
    );
  }

  const updatePose = (f: FighterRuntime, time: number): void => {
    root.position.set(f.x, f.y, f.z);
    root.rotation.set(0, f.facingAngle, 0);

    auraRing.scale.setScalar(1 + Math.sin(time * 5 + f.slot) * 0.05);
    auraMat.opacity = f.isBlocking ? 0.8 : 0.42;

    for (let i = 0; i < skullFlames.length; i++) {
      skullFlames[i].scale.y = 0.85 + Math.sin(time * 16 + i * 1.4) * 0.35;
    }

    for (const mat of emissiveMaterials) {
      if (f.armorFlashTicks > 0) {
        mat.emissive.set('#8A2BE2');
        mat.emissiveIntensity = 2.8;
      } else if (f.counterHitFlashTicks > 0) {
        mat.emissive.set('#DC143C');
        mat.emissiveIntensity = 3.0;
      } else {
        mat.emissive.set(mat === eyeMat ? v.eyeColor : v.accentColor);
        mat.emissiveIntensity =
          mat === eyeMat
            ? v.archetypeStyle === 'spider_man'
              ? 1.3
              : 2.3
            : v.archetypeStyle === 'ghost_rider'
            ? 1.4
            : v.archetypeStyle === 'hulk'
            ? 0.08
            : 0.35;
      }
    }

    const breathe = Math.sin(time * 4.2 + f.slot * 1.5) * 0.03;
    pelvis.position.set(0, (0.92 + breathe) * h, 0);
    pelvis.rotation.set(0, 0, 0);
    torso.rotation.set(0.08, -0.18, 0);
    head.rotation.set(-0.04, 0.16, 0);

    leftArm.shoulder.rotation.set(-0.95, 0.25, 0.22);
    leftArm.elbow.rotation.set(-1.35, 0, 0);
    rightArm.shoulder.rotation.set(-0.85, -0.22, -0.24);
    rightArm.elbow.rotation.set(-1.45, 0, 0);

    leftLeg.hip.rotation.set(-0.28, 0.08, 0.08);
    leftLeg.knee.rotation.set(0.35, 0, 0);
    rightLeg.hip.rotation.set(0.24, -0.08, -0.08);
    rightLeg.knee.rotation.set(0.3, 0, 0);

    if (capeGroup) {
      capeGroup.rotation.x = 0.12 + Math.sin(time * 3.5) * 0.06;
    }

    switch (f.state) {
      case 'WALK_FORWARD':
      case 'WALK_BACK': {
        const dashBoost = f.dashTicks > 0 ? 0.55 : 0.26;
        const stride = Math.sin(f.stateFrame * dashBoost) * 0.52;
        leftLeg.hip.rotation.x = stride;
        rightLeg.hip.rotation.x = -stride;
        leftLeg.knee.rotation.x = Math.max(0.15, -stride * 0.7 + 0.3);
        rightLeg.knee.rotation.x = Math.max(0.15, stride * 0.7 + 0.3);
        torso.rotation.x = f.state === 'WALK_FORWARD' ? 0.2 : -0.08;
        if (f.isBlocking) {
          leftArm.shoulder.rotation.set(-1.35, 0.35, 0.1);
          rightArm.shoulder.rotation.set(-1.35, -0.35, -0.1);
        }
        break;
      }

      case 'SIDESTEP_LEFT':
      case 'SIDESTEP_RIGHT': {
        const lean = f.state === 'SIDESTEP_LEFT' ? -0.24 : 0.24;
        pelvis.rotation.z = lean;
        torso.rotation.z = lean * 0.5;
        pelvis.position.y = 0.86 * h;
        leftLeg.hip.rotation.z = 0.28;
        rightLeg.hip.rotation.z = -0.28;
        break;
      }

      case 'CROUCH': {
        pelvis.position.y = 0.54 * h;
        torso.rotation.x = 0.34;
        leftLeg.hip.rotation.x = -1.05;
        leftLeg.knee.rotation.x = 1.65;
        rightLeg.hip.rotation.x = -0.95;
        rightLeg.knee.rotation.x = 1.55;
        if (f.isCrouchBlocking) {
          leftArm.shoulder.rotation.set(-1.25, 0.3, 0.1);
          rightArm.shoulder.rotation.set(-1.25, -0.3, -0.1);
        }
        break;
      }

      case 'BLOCKSTUN': {
        torso.rotation.x = -0.15;
        leftArm.shoulder.rotation.set(-1.45, 0.4, 0.05);
        leftArm.elbow.rotation.set(-1.6, 0, 0);
        rightArm.shoulder.rotation.set(-1.45, -0.4, -0.05);
        rightArm.elbow.rotation.set(-1.6, 0, 0);
        break;
      }

      case 'HITSTUN': {
        torso.rotation.x = f.wallSplat ? -0.35 : -0.45;
        head.rotation.x = -0.35;
        leftArm.shoulder.rotation.set(-0.3, 0.2, 0.6);
        rightArm.shoulder.rotation.set(-0.3, -0.2, -0.6);
        break;
      }

      case 'LAUNCHED': {
        pelvis.rotation.x = -1.1 - Math.sin(f.stateFrame * 0.15) * 0.25;
        leftArm.shoulder.rotation.set(-0.4, 0, 0.8);
        rightArm.shoulder.rotation.set(-0.4, 0, -0.8);
        leftLeg.hip.rotation.x = -0.4;
        rightLeg.hip.rotation.x = 0.3;
        break;
      }

      case 'KNOCKDOWN':
      case 'KO': {
        pelvis.position.y = 0.22 * h;
        pelvis.rotation.x = -Math.PI / 2 + 0.08;
        torso.rotation.set(0, 0, 0);
        leftArm.shoulder.rotation.set(0.1, 0, 0.65);
        leftArm.elbow.rotation.set(-0.3, 0, 0);
        rightArm.shoulder.rotation.set(0.1, 0, -0.65);
        rightArm.elbow.rotation.set(-0.3, 0, 0);
        leftLeg.hip.rotation.set(0.05, 0, 0.12);
        leftLeg.knee.rotation.set(0.15, 0, 0);
        rightLeg.hip.rotation.set(0.05, 0, -0.12);
        rightLeg.knee.rotation.set(0.15, 0, 0);
        break;
      }

      case 'STARTUP':
      case 'ACTIVE':
      case 'RECOVERY': {
        const m = f.currentMove;
        if (!m) break;
        const total = m.startupFrames + m.activeFrames + m.recoveryFrames;
        const peak = m.startupFrames + m.activeFrames * 0.5;
        const ext =
          f.moveFrame <= peak
            ? Math.min(1, f.moveFrame / Math.max(1, m.startupFrames))
            : Math.max(0, 1 - (f.moveFrame - peak) / Math.max(1, total - peak));

        switch (m.animStyle) {
          case 'jab':
            torso.rotation.y = -0.45 * ext;
            leftArm.shoulder.rotation.set(-1.55 * ext - 0.5 * (1 - ext), 0.1, 0.05);
            leftArm.elbow.rotation.x = -0.15 * ext - 1.2 * (1 - ext);
            break;
          case 'cross':
          case 'palm_thrust':
            torso.rotation.y = 0.58 * ext;
            torso.rotation.x = 0.22 * ext;
            rightArm.shoulder.rotation.set(-1.55 * ext - 0.5 * (1 - ext), -0.1, -0.05);
            rightArm.elbow.rotation.x = -0.1 * ext - 1.2 * (1 - ext);
            break;
          case 'throw_grab':
            torso.rotation.x = 0.25 * ext;
            leftArm.shoulder.rotation.set(-1.45 * ext, -0.15, 0.1);
            rightArm.shoulder.rotation.set(-1.45 * ext, 0.15, -0.1);
            leftArm.elbow.rotation.x = -0.25;
            rightArm.elbow.rotation.x = -0.25;
            break;
          case 'hook':
            torso.rotation.y = 0.72 * ext;
            rightArm.shoulder.rotation.set(-1.45, -0.7 + ext * 1.15, -0.45);
            rightArm.elbow.rotation.x = -1.05;
            break;
          case 'uppercut':
            pelvis.position.y = (0.78 + ext * 0.24) * h;
            torso.rotation.y = 0.5 * ext;
            torso.rotation.x = -0.15 * ext;
            rightArm.shoulder.rotation.set(-2.25 * ext - 0.4 * (1 - ext), 0, -0.1);
            rightArm.elbow.rotation.x = -0.9;
            break;
          case 'low_kick':
            torso.rotation.x = -0.1 * ext;
            leftLeg.hip.rotation.set(-1.15 * ext, 0.2, 0.25 * ext);
            leftLeg.knee.rotation.x = 0.25 * (1 - ext) + 0.15;
            break;
          case 'sweep':
            pelvis.position.y = (0.92 - ext * 0.44) * h;
            torso.rotation.x = 0.35 * ext;
            torso.rotation.y = -0.55 * ext;
            rightLeg.hip.rotation.set(-1.35 * ext, -0.4 * ext, -0.4 * ext);
            rightLeg.knee.rotation.x = 0.12;
            break;
          case 'roundhouse':
            torso.rotation.y = -0.6 * ext;
            torso.rotation.z = 0.28 * ext;
            rightLeg.hip.rotation.set(-1.55 * ext, -0.35 * ext, -0.45 * ext);
            rightLeg.knee.rotation.x = 0.1;
            break;
          case 'axe_kick':
            torso.rotation.x = -0.18 * ext;
            rightLeg.hip.rotation.set(-1.95 * ext, 0, -0.1);
            rightLeg.knee.rotation.x = 0.1;
            break;
          case 'overhead_slam':
            torso.rotation.x = 0.45 * ext;
            leftArm.shoulder.rotation.set(-2.5 + ext * 1.45, 0.1, 0.1);
            rightArm.shoulder.rotation.set(-2.5 + ext * 1.45, -0.1, -0.1);
            leftArm.elbow.rotation.x = -0.25;
            rightArm.elbow.rotation.x = -0.25;
            break;
          case 'shoulder_ram':
            torso.rotation.x = 0.38 * ext;
            torso.rotation.y = -0.75 * ext;
            rightArm.shoulder.rotation.set(-0.6, 0.2, -0.5);
            break;
        }
        break;
      }
    }
  };

  const dispose = (): void => {
    root.traverse((obj) => {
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

  return {
    root,
    proceduralRoot,
    pelvis,
    torso,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    capeGroup,
    auraRing,
    emissiveMaterials,
    updatePose,
    dispose
  };
}
