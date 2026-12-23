// FPP + Tactical controls:
// - Left-Click + Drag: draw straight or subtle curved trajectories on the 3D pitch plane
// - Right-Click + Drag (or Q/E keys): smoothly look around in FPP without breaking arrow drawing
// - Mouse Wheel: fine-tune subtle curve bend
// - V key: toggle FPP <-> Tactical overview camera
// - Goalkeeper FPP: A/D or Left/Right slide left/right naturally relative to keeper's eyes!
import { clamp, fitSubtleCurveFromStroke } from './math.js';

export class InputController {
  constructor(canvas, renderer, callbacks) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.callbacks = callbacks; // { getContext, onPlanChange, onReadyToggle, onGkInput, onActionChange, onToggleCamera }

    this.selectedAction = 'shoot';
    this.isDragging = false;
    this.isLooking = false;
    this.lastLookX = 0;
    this.lastLookY = 0;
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
    this.renderer.setHoverPoint(null);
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

    // Right-Click + Drag smoothly looks around in FPP (both Outfield & GK, never breaks Left-Click arrows!)
    if (e.button === 2) {
      if (this.renderer.cameraMode === 'fpp') {
        this.isLooking = true;
        this.lastLookX = e.clientX;
        this.lastLookY = e.clientY;
        return;
      }
      // In Tactical mode, right-click still dives for GK
      if (ctx.localPlayer.role === 'gk') {
        this.callbacks.onGkInput({ dive: true });
      }
      return;
    }
    if (e.button !== 0) return;

    const pt = this.renderer.screenToGround(e.clientX, e.clientY);
    if (!pt) return;

    // Real-time Goalkeeper rail control via left-click drag (works in BOTH PLAN and PUSH!)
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

    // Smooth FPP look-around on Right-Click + Drag
    if (this.isLooking && this.renderer.cameraMode === 'fpp') {
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.renderer.adjustFppLook(
        dx * 0.0052,
        -dy * 0.0042,
        ctx.localPlayer.role === 'gk',
        ctx.localPlayer.team
      );
      return;
    }

    const pt = this.renderer.screenToGround(e.clientX, e.clientY);
    if (!pt) {
      this.renderer.setHoverPoint(null);
      return;
    }

    if (ctx.phase === 'plan' && ctx.localPlayer.role === 'outfield') {
      this.renderer.setHoverPoint(pt);
    } else {
      this.renderer.setHoverPoint(null);
    }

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

  _handlePointerUp(e) {
    if (e.button === 2 && this.isLooking) {
      this.isLooking = false;
    }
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

    if (code === 'KeyV') {
      this.callbacks.onToggleCamera?.();
      return;
    }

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
    else if (code === 'Space' && ctx.phase === 'plan') {
      e.preventDefault();
      this.callbacks.onReadyToggle();
    }
  }

  _handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  pollContinuous(dt = 1 / 60) {
    const ctx = this.callbacks.getContext();
    if (!ctx || !ctx.active || !ctx.localPlayer) return;

    // Smooth Q/E look-around panning in FPP for both Outfield & GK
    if (this.renderer.cameraMode === 'fpp') {
      let yawDelta = 0;
      if (this.keys.has('KeyQ')) yawDelta -= 1.85 * dt;
      if (this.keys.has('KeyE')) yawDelta += 1.85 * dt;
      if (yawDelta !== 0) {
        this.renderer.adjustFppLook(yawDelta, 0, ctx.localPlayer.role === 'gk', ctx.localPlayer.team);
      }
    }

    if (ctx.localPlayer.role !== 'gk') return;

    let dir = 0;
    if (this.renderer.cameraMode === 'fpp') {
      // Natural left/right relative to the Goalkeeper's own first-person view!
      // Blue GK faces +X: Left = -Z (-1), Right = +Z (+1)
      // Red GK faces -X:  Left = +Z (+1), Right = -Z (-1)
      const leftSign = ctx.localPlayer.team === 'blue' ? -1 : 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir += leftSign;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir -= leftSign;
      if (dir === 0) {
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dir += leftSign;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dir -= leftSign;
      }
    } else {
      // Tactical broadcast view
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dir -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dir += 1;
      if (dir === 0) {
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir += 1;
      }
    }

    if (dir !== 0 || this.lastGkDir !== 0) {
      this.lastGkDir = dir;
      this.callbacks.onGkInput({ dir });
    }
  }
}
