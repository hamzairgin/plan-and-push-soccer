// Overhead 3D straight base-vector aim + Ball Strike Point (hitX, hitY) & live Goalkeeper rail controls
import { buildPlanFromAim, clampStrikePoint } from './math.js?v=20261226_planball_v2';

export class InputController {
  constructor(canvas, renderer, callbacks) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.callbacks = callbacks; // { getContext, onPlanChange, onReadyToggle, onGkInput, onActionChange }

    this.selectedAction = 'shoot';
    this.offballAction = 'move';
    this.hitX = 0;
    this.hitY = 0;
    this.isDragging = false;
    this.aimTarget = null;
    this.previewPlan = null;

    this.keys = new Set();
    this.lastGkDir = 0;
    this.gkPointerActive = false;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onContextMenu = (e) => e.preventDefault();

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  resetTurn() {
    this.isDragging = false;
    this.aimTarget = null;
    this.previewPlan = null;
    this.offballAction = 'move';
    this.hitX = 0;
    this.hitY = 0;
    this.callbacks.onOffballActionChange?.('move');
  }

  setStrikePoint(rawX, rawY) {
    const sp = clampStrikePoint(rawX, rawY);
    this.hitX = sp.hitX;
    this.hitY = sp.hitY;
    const ctx = this.callbacks.getContext();
    const canAimStrike =
      ctx &&
      ctx.phase === 'plan' &&
      ctx.localPlayer &&
      ctx.localPlayer.role === 'outfield' &&
      (ctx.isCarrier || (ctx.canFirstTimeShot && this.offballAction === 'first_time_shot'));
    if (canAimStrike) {
      if (!this.aimTarget && ctx.localPlayer.plan) {
        this.aimTarget = { x: ctx.localPlayer.plan.p2.x, z: ctx.localPlayer.plan.p2.z };
      }
      if (this.aimTarget) {
        this._rebuildPreview(ctx);
        this.callbacks.onPlanChange(this.previewPlan);
      }
    }
    return sp;
  }

  setOffballAction(action) {
    if (action !== 'move' && action !== 'first_time_shot') return;
    this.offballAction = action;
    const ctx = this.callbacks.getContext();
    if (ctx && ctx.phase === 'plan' && ctx.localPlayer && ctx.localPlayer.role === 'outfield' && !ctx.isCarrier) {
      if (!this.aimTarget && ctx.localPlayer.plan) {
        this.aimTarget = { x: ctx.localPlayer.plan.p2.x, z: ctx.localPlayer.plan.p2.z };
      }
      if (this.aimTarget) {
        this._rebuildPreview(ctx);
        this.callbacks.onPlanChange(this.previewPlan);
      }
    }
    this.callbacks.onOffballActionChange?.(action);
  }

  setAction(action) {
    if (action !== 'shoot' && action !== 'pass' && action !== 'dribble') return;
    this.selectedAction = action;
    const ctx = this.callbacks.getContext();
    if (ctx && ctx.phase === 'plan' && ctx.localPlayer && (ctx.localPlayer.role === 'outfield' || ctx.isCarrier) && ctx.isCarrier) {
      if (!this.aimTarget && ctx.localPlayer.plan) {
        this.aimTarget = { x: ctx.localPlayer.plan.p2.x, z: ctx.localPlayer.plan.p2.z };
      }
      if (this.aimTarget) {
        this._rebuildPreview(ctx);
        this.callbacks.onPlanChange(this.previewPlan);
      }
    }
    this.callbacks.onActionChange?.(action);
  }

  _getEffectiveAction(ctx) {
    if (ctx.localPlayer?.role === 'gk' && ctx.isCarrier) {
      return this.selectedAction === 'shoot' ? 'shoot' : 'pass';
    }
    if (!ctx.isCarrier) {
      return ctx.canFirstTimeShot && this.offballAction === 'first_time_shot'
        ? 'first_time_shot'
        : 'move';
    }
    return this.selectedAction;
  }

  _rebuildPreview(ctx) {
    const p = ctx.localPlayer;
    if (!p || !this.aimTarget) {
      this.previewPlan = null;
      return;
    }
    const action = this._getEffectiveAction(ctx);
    const isBallStrike = action === 'shoot' || action === 'first_time_shot' || action === 'pass';
    this.previewPlan = buildPlanFromAim(
      { x: p.x, z: p.z },
      this.aimTarget,
      action,
      ctx.pitch,
      isBallStrike ? this.hitX : 0,
      isBallStrike ? this.hitY : 0
    );
  }

  _handlePointerDown(e) {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer) return;

    const isGkPlanning = ctx.localPlayer.role === 'gk' && ctx.phase === 'plan' && ctx.isCarrier;

    // Right click triggers GK dive/jump (when not in GK distribution planning)!
    if (e.button === 2 && ctx.localPlayer.role === 'gk' && !isGkPlanning) {
      this.triggerGkDive();
      return;
    }
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    e.preventDefault();

    const pt = this.renderer.screenToGround(e.clientX, e.clientY);
    if (!pt) return;

    // Real-time Goalkeeper rail control via mouse/touch drag (when NOT holding ball in PLAN)
    if (ctx.localPlayer.role === 'gk' && !isGkPlanning) {
      this.gkPointerActive = true;
      this.canvas.setPointerCapture?.(e.pointerId);
      this.callbacks.onGkInput({ targetZ: pt.z });
      return;
    }

    // Clean straight base vector aim drag (PLAN phase only; includes GK holding ball)
    if (ctx.phase !== 'plan') return;
    this.isDragging = true;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.aimTarget = pt;
    this._rebuildPreview(ctx);
    this.callbacks.onPlanChange(this.previewPlan);
  }

  _handlePointerMove(e) {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer) return;

    const pt = this.renderer.screenToGround(e.clientX, e.clientY);
    if (!pt) return;

    const isGkPlanning = ctx.localPlayer.role === 'gk' && ctx.phase === 'plan' && ctx.isCarrier;
    if (ctx.localPlayer.role === 'gk' && !isGkPlanning && this.gkPointerActive) {
      this.callbacks.onGkInput({ targetZ: pt.z });
      return;
    }

    if (!this.isDragging || ctx.phase !== 'plan') return;
    this.aimTarget = pt;
    this._rebuildPreview(ctx);
    this.callbacks.onPlanChange(this.previewPlan);
  }

  _handlePointerUp() {
    if (this.gkPointerActive) {
      this.gkPointerActive = false;
    }
    if (!this.isDragging) return;
    this.isDragging = false;
    const ctx = this.callbacks.getContext();
    if (ctx && ctx.phase === 'plan' && this.previewPlan) {
      this.callbacks.onPlanChange(this.previewPlan);
    }
  }

  getCurrentGkKeyDir() {
    let dir = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      dir -= 1;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      dir += 1;
    }
    return dir;
  }

  triggerGkDive() {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer || ctx.localPlayer.role !== 'gk') return;
    const diveDir = this.getCurrentGkKeyDir();
    this.callbacks.onGkInput({ dive: true, diveDir, wantJump: diveDir === 0 });
  }

  _handleKeyDown(e) {
    const code = e.code;
    this.keys.add(code);

    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer) return;

    const isGkPlanning = ctx.localPlayer.role === 'gk' && ctx.phase === 'plan' && ctx.isCarrier;
    if (ctx.localPlayer.role === 'gk' && !isGkPlanning) {
      if (code === 'Space') {
        e.preventDefault();
        this.triggerGkDive();
      }
      return;
    }

    // Outfield (and GK distribution turn) hotkeys
    if (code === 'Digit1' && ctx.isCarrier) this.setAction('shoot');
    else if (code === 'Digit2' && ctx.isCarrier) this.setAction('pass');
    else if (code === 'Digit3' && ctx.isCarrier && ctx.localPlayer.role === 'outfield') this.setAction('dribble');
    else if (code === 'Digit1' && !ctx.isCarrier && ctx.canFirstTimeShot) this.setOffballAction('first_time_shot');
    else if (code === 'Digit2' && !ctx.isCarrier && ctx.canFirstTimeShot) this.setOffballAction('move');
    else if (code === 'Space' && ctx.phase === 'plan') {
      e.preventDefault();
      this.callbacks.onReadyToggle();
    }
  }

  _handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  pollContinuous() {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer || ctx.localPlayer.role !== 'gk') return;
    if (ctx.phase === 'plan' && ctx.isCarrier) return;

    const dir = this.getCurrentGkKeyDir();

    if (dir !== 0 || this.lastGkDir !== 0) {
      this.lastGkDir = dir;
      this.callbacks.onGkInput({ dir });
    }
  }
}
