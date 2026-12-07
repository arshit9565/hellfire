import type { RawPlayerInput } from './types';

function emptyInput(): RawPlayerInput {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    sidestepLeft: false,
    sidestepRight: false,
    b1: false,
    b2: false,
    b3: false,
    b4: false,
    special: false
  };
}

export class InputManager {
  private keysDown = new Set<string>();
  private keyJustPressed = new Set<string>();
  private syntheticInputs: [Partial<RawPlayerInput>, Partial<RawPlayerInput>] = [{}, {}];

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space' ||
      e.code === 'F1'
    ) {
      e.preventDefault();
    }
    if (!e.repeat) {
      this.keyJustPressed.add(e.code);
    }
    this.keysDown.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.keyJustPressed.clear();
  };

  public consumeKeyPressed(code: string): boolean {
    if (this.keyJustPressed.has(code)) {
      this.keyJustPressed.delete(code);
      return true;
    }
    return false;
  }

  public clearJustPressed(): void {
    this.keyJustPressed.clear();
  }

  /** Allows automated tests or AI/virtual controls to inject input cleanly. */
  public setSyntheticInput(slot: 0 | 1, patch: Partial<RawPlayerInput>): void {
    this.syntheticInputs[slot] = { ...this.syntheticInputs[slot], ...patch };
  }

  public clearSyntheticInput(slot: 0 | 1): void {
    this.syntheticInputs[slot] = {};
  }

  public pollPlayer(slot: 0 | 1): RawPlayerInput {
    const out = emptyInput();
    const kd = this.keysDown;

    if (slot === 0) {
      // Player 1: WASD + U/I/J/K + O/Space (Special) + Q/E (Sidestep)
      out.up = kd.has('KeyW');
      out.down = kd.has('KeyS');
      out.left = kd.has('KeyA');
      out.right = kd.has('KeyD');
      out.sidestepLeft = kd.has('KeyQ');
      out.sidestepRight = kd.has('KeyE');
      out.b1 = kd.has('KeyU');
      out.b2 = kd.has('KeyI');
      out.b3 = kd.has('KeyJ');
      out.b4 = kd.has('KeyK');
      out.special = kd.has('KeyO') || kd.has('Space');
    } else {
      // Player 2: Arrow Keys + Numpad 4/5/1/2 + Numpad0/Enter (Special) + Numpad 7/9 (Sidestep)
      out.up = kd.has('ArrowUp');
      out.down = kd.has('ArrowDown');
      out.left = kd.has('ArrowLeft');
      out.right = kd.has('ArrowRight');
      out.sidestepLeft = kd.has('Numpad7') || kd.has('BracketLeft');
      out.sidestepRight = kd.has('Numpad9') || kd.has('BracketRight');
      out.b1 = kd.has('Numpad4');
      out.b2 = kd.has('Numpad5');
      out.b3 = kd.has('Numpad1');
      out.b4 = kd.has('Numpad2');
      out.special = kd.has('Numpad0') || kd.has('Enter') || kd.has('NumpadEnter');
    }

    // Merge Web Gamepad API for connected gamepads
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads[slot];
    if (gp && gp.connected) {
      const deadzone = 0.35;
      const axX = gp.axes[0] ?? 0;
      const axY = gp.axes[1] ?? 0;
      const dUp = gp.buttons[12]?.pressed ?? false;
      const dDown = gp.buttons[13]?.pressed ?? false;
      const dLeft = gp.buttons[14]?.pressed ?? false;
      const dRight = gp.buttons[15]?.pressed ?? false;

      if (axY < -deadzone || dUp) out.up = true;
      if (axY > deadzone || dDown) out.down = true;
      if (axX < -deadzone || dLeft) out.left = true;
      if (axX > deadzone || dRight) out.right = true;

      if (gp.buttons[4]?.pressed) out.sidestepLeft = true; // LB / L1
      if (gp.buttons[5]?.pressed) out.special = true; // RB / R1 -> Special

      if (gp.buttons[2]?.pressed) out.b1 = true; // X / Square -> 1 (Left Punch)
      if (gp.buttons[3]?.pressed) out.b2 = true; // Y / Triangle -> 2 (Right Punch)
      if (gp.buttons[0]?.pressed) out.b3 = true; // A / Cross -> 3 (Left Kick)
      if (gp.buttons[1]?.pressed) out.b4 = true; // B / Circle -> 4 (Right Kick)
    }

    // Merge synthetic input if present
    const syn = this.syntheticInputs[slot];
    if (syn.up !== undefined) out.up = out.up || syn.up;
    if (syn.down !== undefined) out.down = out.down || syn.down;
    if (syn.left !== undefined) out.left = out.left || syn.left;
    if (syn.right !== undefined) out.right = out.right || syn.right;
    if (syn.sidestepLeft !== undefined) out.sidestepLeft = out.sidestepLeft || syn.sidestepLeft;
    if (syn.sidestepRight !== undefined) out.sidestepRight = out.sidestepRight || syn.sidestepRight;
    if (syn.b1 !== undefined) out.b1 = out.b1 || syn.b1;
    if (syn.b2 !== undefined) out.b2 = out.b2 || syn.b2;
    if (syn.b3 !== undefined) out.b3 = out.b3 || syn.b3;
    if (syn.b4 !== undefined) out.b4 = out.b4 || syn.b4;
    if (syn.special !== undefined) out.special = out.special || syn.special;

    return out;
  }
}
