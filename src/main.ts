import * as THREE from 'three';
import { SoundManager } from './audio/SoundManager';
import { FIGHTER_REGISTRY, getFighterConfig } from './configs/fighters';
import { STAGE_REGISTRY, getStageConfig } from './configs/stages';
import { InputManager } from './engine/InputManager';
import { MatchEngine } from './engine/MatchEngine';
import { MidpointCamera } from './engine/MidpointCamera';
import type { DummyMode, MatchSnapshot } from './engine/types';
import { DebugVisualizer } from './entities/DebugVisualizer';
import { buildFighterMesh, type ArticulatedFighter } from './entities/FighterMeshBuilder';
import { ParticleSystem } from './entities/ParticleSystem';
import { SpecialCinematicSystem } from './entities/SpecialCinematicSystem';
import { buildStage, type BuiltStage } from './entities/StageBuilder';
import { DebugOverlay } from './ui/DebugOverlay';
import { MatchHUD } from './ui/MatchHUD';
import { PostMatchScreen } from './ui/PostMatchScreen';
import { SelectScreen, type MatchSelection } from './ui/SelectScreen';
import { TitleScreen } from './ui/TitleScreen';
import './ui/styles.css';

class HellfireApp {
  private canvas: HTMLCanvasElement;
  private uiRoot: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private cameraCtrl: MidpointCamera;
  private inputManager = new InputManager();
  private audio = new SoundManager();

  private titleScreen: TitleScreen | null = null;
  private selectScreen: SelectScreen | null = null;
  private matchHUD: MatchHUD | null = null;
  private debugOverlay: DebugOverlay | null = null;
  private postMatchScreen: PostMatchScreen | null = null;

  private matchEngine: MatchEngine | null = null;
  private stageHandle: BuiltStage | null = null;
  private fighterMeshes: [ArticulatedFighter, ArticulatedFighter] | null = null;
  private particles: ParticleSystem | null = null;
  private specialVfx: SpecialCinematicSystem | null = null;
  private debugVisualizer: DebugVisualizer | null = null;

  private lastSelection: MatchSelection = {
    p1FighterId: FIGHTER_REGISTRY[0]?.id ?? 'hulk',
    p2FighterId: FIGHTER_REGISTRY[1]?.id ?? 'ghost_rider',
    stageId: STAGE_REGISTRY[0]?.id ?? 'underground_arena',
    dummyMode: 'OFF',
    totalRounds: 3
  };

  private lastTime = performance.now();
  private elapsedTime = 0;

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.uiRoot = document.getElementById('ui-root') as HTMLElement;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#09090B');
    this.cameraCtrl = new MidpointCamera(window.innerWidth / window.innerHeight);

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onGlobalKeyDown);
    window.addEventListener('pointerdown', this.onFirstGesture, { once: true });
    window.addEventListener('keydown', this.onFirstGesture, { once: true });

    this.showTitleScreen();
    requestAnimationFrame(this.animate);
  }

  private onFirstGesture = (): void => {
    this.audio.unlock();
  };

  private onResize = (): void => {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.cameraCtrl.resize(window.innerWidth / window.innerHeight);
  };

  private onGlobalKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'F1' && this.debugOverlay && this.matchEngine) {
      e.preventDefault();
      const vis = this.debugOverlay.toggle();
      this.debugVisualizer?.setVisible(vis);
    } else if (e.code === 'Escape' && this.matchEngine) {
      e.preventDefault();
      this.showSelectScreen();
    }
  };

  private clearScreens(): void {
    this.titleScreen?.dispose();
    this.titleScreen = null;
    this.selectScreen?.dispose();
    this.selectScreen = null;
    this.postMatchScreen?.dispose();
    this.postMatchScreen = null;
  }

  private clearMatchScene(): void {
    this.matchHUD?.dispose();
    this.matchHUD = null;
    this.debugOverlay?.dispose();
    this.debugOverlay = null;
    this.matchEngine = null;

    if (this.fighterMeshes) {
      this.scene.remove(this.fighterMeshes[0].root);
      this.scene.remove(this.fighterMeshes[1].root);
      this.fighterMeshes[0].dispose();
      this.fighterMeshes[1].dispose();
      this.fighterMeshes = null;
    }

    this.stageHandle?.dispose();
    this.stageHandle = null;

    this.particles?.dispose(this.scene);
    this.particles = null;

    this.specialVfx?.dispose(this.scene);
    this.specialVfx = null;

    this.debugVisualizer?.dispose(this.scene);
    this.debugVisualizer = null;
  }

  private showTitleScreen(): void {
    this.clearMatchScene();
    this.clearScreens();
    this.titleScreen = new TitleScreen(this.uiRoot, () => {
      this.audio.unlock();
      this.audio.playCoin();
      this.showSelectScreen();
    });
  }

  private showSelectScreen(): void {
    this.clearMatchScene();
    this.clearScreens();
    this.selectScreen = new SelectScreen(
      this.uiRoot,
      this.lastSelection,
      (sel) => {
        this.audio.playConfirm();
        this.lastSelection = sel;
        this.startMatch(sel);
      },
      () => {
        this.audio.playSelect();
        this.showTitleScreen();
      },
      () => this.audio.playSelect()
    );
  }

  private startMatch(sel: MatchSelection): void {
    this.clearMatchScene();
    this.clearScreens();

    const p1Config = getFighterConfig(sel.p1FighterId);
    const p2Config = getFighterConfig(sel.p2FighterId);
    const stageConfig = getStageConfig(sel.stageId);

    this.stageHandle = buildStage(stageConfig, this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.specialVfx = new SpecialCinematicSystem(this.scene);
    this.debugVisualizer = new DebugVisualizer(this.scene);

    const mesh1 = buildFighterMesh(p1Config, 0);
    const mesh2 = buildFighterMesh(p2Config, 1);
    this.scene.add(mesh1.root, mesh2.root);
    this.fighterMeshes = [mesh1, mesh2];

    this.cameraCtrl.reset();

    this.matchEngine = new MatchEngine(
      p1Config,
      p2Config,
      stageConfig,
      this.inputManager,
      {
        onAttackStartup: (fighter, move) => {
          this.audio.playAttackStartup(fighter, move);
        },
        onHit: (ev, move) => {
          this.audio.playHit(ev, move);
        },
        onBlock: (ev) => {
          this.audio.playBlock(ev);
        },
        onKnockdown: (fighter) => {
          this.audio.playKnockdown(fighter);
        },
        onSpecialMove: (stage, ev) => {
          this.audio.playSpecialMove(stage, ev);
        },
        onCombatEvent: (ev) => {
          this.particles?.emitCombatSparks(ev);
          if (ev.type === 'SPECIAL_HIT') {
            this.particles?.spawnBurst(ev.position, 32, '#FF5500', '#8A2BE2');
            this.cameraCtrl.addShake(0.32);
          } else if (ev.type === 'SPECIAL_START') {
            this.particles?.spawnBurst(ev.position, 20, '#8A2BE2', '#DC143C');
            this.cameraCtrl.addShake(0.14);
          } else if (ev.type === 'KO' || ev.type === 'WALL_SPLAT') {
            this.cameraCtrl.addShake(0.24);
          } else if (ev.type === 'COUNTER_HIT' || ev.type === 'LAUNCH' || ev.type === 'THROW') {
            this.cameraCtrl.addShake(0.16);
          } else if (ev.type === 'HIT') {
            this.cameraCtrl.addShake(0.1);
          } else {
            this.cameraCtrl.addShake(0.05);
          }
        },
        onMatchEnd: (snap: MatchSnapshot) => {
          this.showPostMatch(snap);
        }
      },
      sel.dummyMode,
      sel.totalRounds
    );

    const roundsToWin = Math.ceil(sel.totalRounds / 2);
    this.matchHUD = new MatchHUD(
      this.uiRoot,
      p1Config.name,
      p2Config.name,
      roundsToWin,
      this.audio.isMuted(),
      () => this.audio.toggleMute()
    );
    this.debugOverlay = new DebugOverlay(this.uiRoot, (mode: DummyMode) => {
      this.matchEngine?.setDummyMode(mode);
    });

    (window as unknown as Record<string, unknown>).__HELLFIRE__ = {
      getSnapshot: () => this.matchEngine?.getSnapshot(),
      getAudioStatus: () => this.audio.getDebugStatus(),
      setDummyMode: (m: DummyMode) => this.matchEngine?.setDummyMode(m),
      injectInput: (slot: 0 | 1, patch: Record<string, boolean>) =>
        this.inputManager.setSyntheticInput(slot, patch),
      clearInput: (slot: 0 | 1) => this.inputManager.clearSyntheticInput(slot),
      toggleDebug: () => {
        if (!this.debugOverlay) return false;
        const vis = this.debugOverlay.toggle();
        this.debugVisualizer?.setVisible(vis);
        return vis;
      }
    };
  }

  private showPostMatch(snap: MatchSnapshot): void {
    this.postMatchScreen?.dispose();
    this.postMatchScreen = new PostMatchScreen(
      this.uiRoot,
      snap,
      () => {
        this.audio.playConfirm();
        this.startMatch(this.lastSelection);
      },
      () => {
        this.audio.playSelect();
        this.showSelectScreen();
      },
      () => {
        this.audio.playSelect();
        this.showTitleScreen();
      }
    );
  }

  private animate = (now: number): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.0001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsedTime += dt;

    if (this.matchEngine && this.fighterMeshes) {
      this.matchEngine.advanceFrameTime(dt);
      const snap = this.matchEngine.getSnapshot();
      const [p1, p2] = snap.fighters;

      this.fighterMeshes[0].updatePose(p1, this.elapsedTime);
      this.fighterMeshes[1].updatePose(p2, this.elapsedTime);
      this.stageHandle?.update(this.elapsedTime);
      this.particles?.update(dt, this.elapsedTime);
      this.specialVfx?.syncCraters(snap.craters);
      this.specialVfx?.update(snap.specialCinematic, p1, p2, dt, this.elapsedTime);
      this.debugVisualizer?.update(p1, p2);
      this.cameraCtrl.update(p1, p2, dt, snap.specialCinematic);

      this.matchHUD?.update(snap);
      this.debugOverlay?.update(snap);
    }

    this.renderer.render(this.scene, this.cameraCtrl.camera);
  };
}

new HellfireApp();
