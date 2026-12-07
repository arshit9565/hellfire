import type {
  AttackButton,
  CommandDirection,
  MoveDefinition
} from '../configs/fighters/schema';
import {
  INPUT_BUFFER_FRAMES,
  type BufferedFrame,
  type RawPlayerInput
} from './types';

export class InputBuffer {
  private frames: BufferedFrame[] = [];
  private prevHeld: Set<AttackButton> = new Set();
  private prevDown = false;
  private lastDownReleaseTick = -999;
  private doubleTapDownTriggered = false;

  private prevForward = false;
  private lastForwardReleaseTick = -999;
  private dashForwardTriggered = false;

  private prevBack = false;
  private lastBackReleaseTick = -999;
  private dashBackTriggered = false;

  public reset(): void {
    this.frames = [];
    this.prevHeld.clear();
    this.prevDown = false;
    this.lastDownReleaseTick = -999;
    this.doubleTapDownTriggered = false;
    this.prevForward = false;
    this.lastForwardReleaseTick = -999;
    this.dashForwardTriggered = false;
    this.prevBack = false;
    this.lastBackReleaseTick = -999;
    this.dashBackTriggered = false;
  }

  /**
   * Records 1 deterministic tick of input into the 10-frame Tekken 3 buffer.
   */
  public push(
    tick: number,
    raw: RawPlayerInput,
    facingRight: boolean
  ): BufferedFrame {
    const forward = facingRight ? raw.right && !raw.left : raw.left && !raw.right;
    const back = facingRight ? raw.left && !raw.right : raw.right && !raw.left;

    // Double-tap Down -> foreground sidestep (classic Tekken d, d)
    if (raw.down && !this.prevDown) {
      if (tick - this.lastDownReleaseTick <= 10) {
        this.doubleTapDownTriggered = true;
      }
    } else if (!raw.down && this.prevDown) {
      this.lastDownReleaseTick = tick;
      this.doubleTapDownTriggered = false;
    }
    this.prevDown = raw.down;

    // Double-tap Forward -> Forward Dash (f, f)
    this.dashForwardTriggered = false;
    if (forward && !this.prevForward) {
      if (tick - this.lastForwardReleaseTick <= 11) {
        this.dashForwardTriggered = true;
      }
    } else if (!forward && this.prevForward) {
      this.lastForwardReleaseTick = tick;
    }
    this.prevForward = forward;

    // Double-tap Back -> Backdash (b, b)
    this.dashBackTriggered = false;
    if (back && !this.prevBack) {
      if (tick - this.lastBackReleaseTick <= 11) {
        this.dashBackTriggered = true;
      }
    } else if (!back && this.prevBack) {
      this.lastBackReleaseTick = tick;
    }
    this.prevBack = back;

    let dir: CommandDirection = 'N';
    if (raw.down && forward) dir = 'DF';
    else if (raw.down && back) dir = 'DB';
    else if (raw.down) dir = 'D';
    else if (raw.up) dir = 'U';
    else if (forward) dir = 'F';
    else if (back) dir = 'B';

    const heldButtons: AttackButton[] = [];
    if (raw.b1) heldButtons.push('1');
    if (raw.b2) heldButtons.push('2');
    if (raw.b3) heldButtons.push('3');
    if (raw.b4) heldButtons.push('4');
    if (raw.special) heldButtons.push('S');

    const pressedButtons = heldButtons.filter((b) => !this.prevHeld.has(b));
    this.prevHeld = new Set(heldButtons);

    const frame: BufferedFrame = {
      tick,
      dir,
      forward,
      back,
      down: raw.down,
      up: raw.up,
      sidestepLeft: raw.sidestepLeft || raw.up,
      sidestepRight: raw.sidestepRight || this.doubleTapDownTriggered,
      dashForward: this.dashForwardTriggered,
      dashBack: this.dashBackTriggered,
      pressedButtons,
      heldButtons,
      specialPressed: pressedButtons.includes('S')
    };

    this.frames.push(frame);
    if (this.frames.length > INPUT_BUFFER_FRAMES) {
      this.frames.shift();
    }

    return frame;
  }

  public getLatest(): BufferedFrame | null {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1] : null;
  }

  public getFrames(): readonly BufferedFrame[] {
    return this.frames;
  }

  public consumeSpecialPress(): boolean {
    for (let i = this.frames.length - 1; i >= Math.max(0, this.frames.length - 4); i--) {
      if (this.frames[i].specialPressed) {
        this.frames[i].specialPressed = false;
        const idx = this.frames[i].pressedButtons.indexOf('S');
        if (idx !== -1) this.frames[i].pressedButtons.splice(idx, 1);
        return true;
      }
    }
    return false;
  }

  /**
   * Checks the 10-frame buffer for a 2-button throw (1+3 or 2+4),
   * chain cancels, directional command normals, or standing limb normals.
   */
  public matchMove(
    moves: MoveDefinition[],
    activeMoveId: string | null,
    canCancel: boolean
  ): MoveDefinition | null {
    if (this.frames.length === 0) return null;

    // 0. Check 2-button Throws (1+3 or 2+4 within recent 3 frames) when in neutral
    if (!activeMoveId) {
      const throwWindow = this.frames.slice(-3);
      const recentPressed = new Set<AttackButton>();
      const recentHeld = new Set<AttackButton>();
      for (const f of throwWindow) {
        f.pressedButtons.forEach((b) => recentPressed.add(b));
        f.heldButtons.forEach((b) => recentHeld.add(b));
      }

      const throw13 =
        (recentPressed.has('1') && recentHeld.has('3')) ||
        (recentPressed.has('3') && recentHeld.has('1'));
      const throw24 =
        (recentPressed.has('2') && recentHeld.has('4')) ||
        (recentPressed.has('4') && recentHeld.has('2'));

      if (throw13 || throw24) {
        const pair: ['1', '3'] | ['2', '4'] = throw13 ? ['1', '3'] : ['2', '4'];
        const throwMove =
          moves.find(
            (m) =>
              m.isThrow &&
              m.throwPair &&
              m.throwPair[0] === pair[0] &&
              m.throwPair[1] === pair[1]
          ) ?? moves.find((m) => m.isThrow);
        if (throwMove) {
          return throwMove;
        }
      }
    }

    // Look back across the 10-frame buffer for a fresh button press
    const searchWindow = this.frames.slice(-Math.min(7, this.frames.length));
    let targetButton: AttackButton | null = null;
    let pressDir: CommandDirection = 'N';

    for (let i = searchWindow.length - 1; i >= 0; i--) {
      const f = searchWindow[i];
      const nonSpecial = f.pressedButtons.find((b) => b !== 'S');
      if (nonSpecial) {
        targetButton = nonSpecial;
        pressDir = f.dir;
        break;
      }
    }

    if (!targetButton) return null;

    const recentDirs = new Set<CommandDirection>([pressDir]);
    for (let i = Math.max(0, this.frames.length - 4); i < this.frames.length; i++) {
      recentDirs.add(this.frames[i].dir);
    }

    // 1. Chain cancel extensions during active/cancel window
    if (activeMoveId && canCancel) {
      const chainMatches = moves.filter(
        (m) =>
          !m.isThrow &&
          !m.isWakeupAttack &&
          m.button === targetButton &&
          m.chainFrom &&
          m.chainFrom.includes(activeMoveId)
      );
      if (chainMatches.length > 0) {
        const dirChain = chainMatches.find(
          (m) => m.direction && recentDirs.has(m.direction)
        );
        return dirChain ?? chainMatches.find((m) => !m.direction) ?? chainMatches[0];
      }
      return null;
    }

    if (activeMoveId) {
      return null;
    }

    // 2. Standalone command normals
    const standalone = moves.filter(
      (m) =>
        !m.isThrow &&
        !m.isWakeupAttack &&
        m.button === targetButton &&
        (!m.chainFrom || m.chainFrom.length === 0)
    );

    const dirPriority: CommandDirection[] = ['DF', 'DB', 'F', 'B', 'D', 'U'];
    for (const d of dirPriority) {
      if (recentDirs.has(d)) {
        const match = standalone.find((m) => m.direction === d);
        if (match) return match;
      }
    }

    // 3. Neutral limb normal
    return standalone.find((m) => !m.direction || m.direction === 'N') ?? null;
  }

  public consumeLatestPress(button: AttackButton): void {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const idx = this.frames[i].pressedButtons.indexOf(button);
      if (idx !== -1) {
        this.frames[i].pressedButtons.splice(idx, 1);
        return;
      }
    }
  }

  public consumeThrowPresses(pair: ['1', '3'] | ['2', '4']): void {
    this.consumeLatestPress(pair[0]);
    this.consumeLatestPress(pair[1]);
  }
}
