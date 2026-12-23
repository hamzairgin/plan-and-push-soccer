// Mouse trajectory drawing (with subtle curve clamping) & real-time Goalkeeper controls
import { clamp, fitSubtleCurveFromStroke } from './math.js';

export class InputController {
  constructor(canvas, renderer, callbacks) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.callbacks = callbacks; // { getContext, onPlanChange, onReadyToggle, onGkInput, onActionChange }

    this.selectedAction = 'shoot';
    this.isDragging = false;
    this.strokePoints = [];
    this.extraBend = 0;
    this.previewPlan = null;

    this.keys = new Set();
    this.lastGkDir = 0;
    this.gkPointerActive = false;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onContextMenu = (e) => e.preventDefault();

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  resetTurn() {
    this.isDragging = false;
    this.strokePoints = [];
    this.extraBend = 0;
    this.previewPlan = null;
  }

  setAction(action) {
    if (action !== 'shoot' && action !== 'pass' && action !== 'dribble') return;
    this.selectedAction = action;
    const ctx = this.callbacks.getContext();
    if (ctx && ctx.phase === 'plan' && ctx.localPlayer && ctx.localPlayer.role === 'outfield' && ctx.isCarrier) {
      if (this.strokePoints.length > 0) {
        this._rebuildPreview(ctx);
        this.callbacks.onPlanChange(this.previewPlan);
      } else if (ctx.localPlayer.plan) {
        const rebuilt = fitSubtleCurveFromStroke(
          { x: ctx.localPlayer.x, z: ctx.localPlayer.z },
          [ctx.localPlayer.plan.p1, ctx.localPlayer.plan.p2],
          action,
          ctx.pitch,
          this.extraBend
        );
        this.previewPlan = rebuilt;
        this.callbacks.onPlanChange(rebuilt);
      }
    }
    this.callbacks.onActionChange?.(action);
  }

  nudgeBend(delta) {
    this.extraBend = clamp(this.extraBend + delta, -1, 1);
    const ctx = this.callbacks.getContext();
    if (!ctx || ctx.phase !== 'plan' || !ctx.localPlayer || ctx.localPlayer.role !== 'outfield') return;
    if (this.strokePoints.length > 0) {
      this._rebuildPreview(ctx);
      if (!this.isDragging) {
        this.callbacks.onPlanChange(this.previewPlan);
      }
    } else if (ctx.localPlayer.plan) {
      const p = ctx.localPlayer.plan;
      this.strokePoints = [p.p0, p.p1, p.p2];
      this._rebuildPreview(ctx);
      this.callbacks.onPlanChange(this.previewPlan);
    }
  }

  _getEffectiveAction(ctx) {
    if (!ctx.isCarrier) return 'move';
    return this.selectedAction;
  }

  _rebuildPreview(ctx) {
    const p = ctx.localPlayer;
    if (!p || this.strokePoints.length === 0) {
      this.previewPlan = null;
      return;
    }
    const action = this._getEffectiveAction(ctx);
    this.previewPlan = fitSubtleCurveFromStroke(
      { x: p.x, z: p.z },
      this.strokePoints,
      action,
      ctx.pitch,
      this.extraBend
    );
  }

  _handlePointerDown(e) {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer) return;

    // Right click triggers GK dive!
    if (e.button === 2 && ctx.localPlayer.role === 'gk') {
      this.callbacks.onGkInput({ dive: true });
      return;
    }
    if (e.button !== 0) return;

    const pt = this.renderer.screenToGround(e.clientX, e.clientY);
    if (!pt) return;

    // Real-time Goalkeeper rail control via mouse drag (works in BOTH PLAN and PUSH!)
    if (ctx.localPlayer.role === 'gk') {
      this.gkPointerActive = true;
      this.callbacks.onGkInput({ targetZ: pt.z });
      return;
    }

    // Outfield planning drag (PLAN phase only)
    if (ctx.phase !== 'plan') return;
    this.isDragging = true;
    this.extraBend = 0;
    this.strokePoints = [{ x: ctx.localPlayer.x, z: ctx.localPlayer.z }, pt];
    this._rebuildPreview(ctx);
    this.callbacks.onPlanChange(this.previewPlan);
  }

  _handlePointerMove(e) {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer) return;

    const pt = this.renderer.screenToGround(e.clientX, e.clientY);
    if (!pt) return;

    if (ctx.localPlayer.role === 'gk' && this.gkPointerActive) {
      this.callbacks.onGkInput({ targetZ: pt.z });
      return;
    }

    if (!this.isDragging || ctx.phase !== 'plan') return;
    const prev = this.strokePoints[this.strokePoints.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 0.18) {
      this.strokePoints.push(pt);
      if (this.strokePoints.length > 72) {
        this.strokePoints.splice(1, 1);
      }
      this._rebuildPreview(ctx);
    }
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

  _handleWheel(e) {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || ctx.phase !== 'plan' || !ctx.localPlayer || ctx.localPlayer.role !== 'outfield') {
      return;
    }
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.22 : 0.22;
    this.nudgeBend(delta);
  }

  _handleKeyDown(e) {
    const code = e.code;
    this.keys.add(code);

    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer) return;

    if (ctx.localPlayer.role === 'gk') {
      if (code === 'Space') {
        e.preventDefault();
        this.callbacks.onGkInput({ dive: true });
      }
      return;
    }

    // Outfield hotkeys
    if (code === 'Digit1' && ctx.isCarrier) this.setAction('shoot');
    else if (code === 'Digit2' && ctx.isCarrier) this.setAction('pass');
    else if (code === 'Digit3' && ctx.isCarrier) this.setAction('dribble');
    else if (code === 'KeyQ') this.nudgeBend(0.28);
    else if (code === 'KeyE') this.nudgeBend(-0.28);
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

    let dir = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dir -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dir += 1;
    // Also support A/D gently for comfort along screen axis
    if (dir === 0) {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir += 1;
    }

    if (dir !== 0 || this.lastGkDir !== 0) {
      this.lastGkDir = dir;
      this.callbacks.onGkInput({ dir });
    }
  }
}
