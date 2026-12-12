/**
 * AI Dorm Social, Autonomous Life & Rotation Engine
 * - Manual character switching (default; never force-switches by active model).
 * - Optional automatic rotation: interval (minutes), turns (completed turns), time_of_day (4 daily shifts).
 * - Rich autonomous triggers for BOTH roommate visits AND character signature easter eggs:
 *   idle cozy visits, post-task celebrations, post-error roommate drop-ins, mealtime foodie/cosplay
 *   easter eggs, and idle cosplay/quirk easter eggs — without ever interrupting active coding or questions.
 */

import {
  CHARACTER_IDS,
  VISIT_SCRIPTS,
  getCharacter,
  getTimeOfDayCharacter,
  isMealtimeWindow,
} from './characters-catalog.mjs';

export class SocialEngine {
  constructor(stateStore, { now = () => Date.now(), random = () => Math.random() } = {}) {
    this.store = stateStore;
    this.now = now;
    this.random = random;

    const ts = this.now();
    this.lastRotationAt = ts;
    this.turnsSinceRotation = 0;
    this.lastVisitAt = 0;
    this.lastSignatureAt = 0;
    this.lastAutoCheckAt = 0;
    this.visitCooldownMs = 5 * 60 * 1000; // 5 minutes between automatic visits
    this.signatureCooldownMs = 10 * 60 * 1000; // 10 minutes between automatic signature easter eggs
    this.visitTurnDurationMs = 9000; // 9s per line so reading & clicking buttons feels effortless
    this.activeVisit = null;
    this.lastVisitorId = '';
    this.lastVisitEndedAt = 0;
    this.pendingOopsVisitAt = 0;
    this.scriptCursor = 0;
    this.recentVisitIds = [];
  }

  switchCharacter(nextId, { reason = 'manual', announce = true } = {}) {
    if (!CHARACTER_IDS.includes(nextId)) return false;
    const prevId = this.store.settings.activeCharacter;
    if (prevId === nextId) {
      if (announce) {
        const ch = getCharacter(nextId);
        this.store.setBubble(ch.greeting, { speakerId: nextId, durationMs: 5200, kind: 'greet' });
      }
      return false;
    }

    const prevCh = getCharacter(prevId);
    const nextCh = getCharacter(nextId);
    this.activeVisit = null;
    this.pendingOopsVisitAt = 0;
    this.store.updateSettings({ activeCharacter: nextId });
    this.lastRotationAt = this.now();
    this.turnsSinceRotation = 0;

    if (announce && this.store.settings.showBubbles && !(this.store.bubble && this.store.bubble.sticky)) {
      const msg =
        reason === 'manual' || reason === 'visit-handoff'
          ? nextCh.greeting
          : `${prevCh.name}：${prevCh.handoffLeave} → ${nextCh.name}：${nextCh.handoffJoin}`;
      this.store.setBubble(msg, { speakerId: nextId, durationMs: 6800, kind: 'handoff' });
    }
    return true;
  }

  _pickNextRoommate(currentId) {
    const idx = CHARACTER_IDS.indexOf(currentId);
    return CHARACTER_IDS[(idx + 1) % CHARACTER_IDS.length];
  }

  _isBusyOrAsking() {
    const p = this.store.phase;
    return p === 'thinking' || p === 'reading' || p === 'writing' || p === 'running' || p === 'asking';
  }

  onToolError() {
    if (!this.store.settings.autoVisitEnabled || !this.store.settings.showBubbles) return;
    if (this.activeVisit) return;
    const ts = this.now();
    if (this.lastVisitAt > 0 && ts - this.lastVisitAt < this.visitCooldownMs) return;
    if (this.random() <= 0.3) {
      this.pendingOopsVisitAt = ts + 3800;
    }
  }

  onTurnCompleted({ turnToolCount = 0 } = {}) {
    this.turnsSinceRotation += 1;
    const { rotationMode, rotationTurns, activeCharacter } = this.store.settings;

    if (rotationMode === 'turns' && this.turnsSinceRotation >= rotationTurns) {
      const nextId = this._pickNextRoommate(activeCharacter);
      this.switchCharacter(nextId, { reason: 'turns', announce: true });
      return { rotated: true, nextCharacter: nextId };
    }

    // Celebratory roommate visit or signature easter egg after completing work
    const visitProb = turnToolCount >= 5 ? 0.45 : turnToolCount >= 2 ? 0.30 : 0.20;
    if (this.maybeAutoVisit('happy', visitProb)) {
      return { rotated: false, nextCharacter: activeCharacter, triggered: 'visit' };
    }
    if (turnToolCount >= 4 && this.maybeAutoSignature('celebrate', 0.28)) {
      return { rotated: false, nextCharacter: activeCharacter, triggered: 'signature' };
    }
    return { rotated: false, nextCharacter: activeCharacter };
  }

  tick() {
    const ts = this.now();
    let changed = false;

    // 1. Advance active visit dialogue turns
    if (this.activeVisit) {
      const elapsed = ts - this.activeVisit.stepChangedAt;
      if (elapsed >= this.visitTurnDurationMs) {
        if (this.activeVisit.stepIndex + 1 < this.activeVisit.turns.length) {
          this.activeVisit.stepIndex += 1;
          this.activeVisit.stepChangedAt = ts;
          changed = true;
        } else {
          this.lastVisitorId = this.activeVisit.visitorId;
          this.lastVisitEndedAt = ts;
          this.activeVisit = null;
          changed = true;
        }
      }
      return changed;
    }

    // 2. Check optional automatic rotation rules (never triggered in 'manual' mode)
    const { rotationMode, rotationIntervalMin, activeCharacter } = this.store.settings;
    if (rotationMode === 'interval') {
      const intervalMs = rotationIntervalMin * 60 * 1000;
      if (ts - this.lastRotationAt >= intervalMs && !this._isBusyOrAsking()) {
        const nextId = this._pickNextRoommate(activeCharacter);
        if (this.switchCharacter(nextId, { reason: 'interval', announce: true })) {
          changed = true;
        }
      }
    } else if (rotationMode === 'time_of_day') {
      const desired = getTimeOfDayCharacter(new Date(ts));
      if (desired !== activeCharacter && !this._isBusyOrAsking()) {
        if (this.switchCharacter(desired, { reason: 'time_of_day', announce: true })) {
          changed = true;
        }
      }
    }

    // 3. Pending post-error roommate visit (once oops settles back to idle)
    if (!changed && this.pendingOopsVisitAt > 0 && ts >= this.pendingOopsVisitAt) {
      this.pendingOopsVisitAt = 0;
      if (this.store.phase === 'idle' && !this.store.override && !this.store.bubble?.sticky) {
        if (this.triggerVisit({ trigger: 'oops' })) {
          return true;
        }
      }
    }

    // 4. Autonomous idle life (balanced mealtime/idle easter eggs & cozy roommate visits)
    if (
      !changed &&
      this.store.phase === 'idle' &&
      !this.store.override &&
      !this.store.bubble?.sticky &&
      ts - this.lastAutoCheckAt >= 35 * 1000
    ) {
      this.lastAutoCheckAt = ts;
      const idleMs = ts - this.store.lastActivityAt;

      if (idleMs >= 35 * 1000 && isMealtimeWindow(new Date(ts))) {
        if (this.maybeAutoSignature('mealtime', 0.35)) {
          return true;
        }
      }
      if (idleMs >= 60 * 1000) {
        if (this.maybeAutoVisit('idle', 0.20)) {
          return true;
        }
        if (this.maybeAutoSignature('idle', 0.18)) {
          return true;
        }
      }
    }

    return changed;
  }

  triggerVisit({ visitorId = null, trigger = 'manual' } = {}) {
    const hostId = this.store.settings.activeCharacter;
    let candidates = VISIT_SCRIPTS.filter((s) => s.host === hostId);
    if (visitorId && CHARACTER_IDS.includes(visitorId) && visitorId !== hostId) {
      const exact = candidates.filter((s) => s.visitor === visitorId);
      if (exact.length > 0) candidates = exact;
    }
    if (trigger !== 'manual') {
      const matching = candidates.filter((s) => s.triggers.includes(trigger));
      if (matching.length > 0) candidates = matching;
    }
    if (candidates.length === 0) return null;

    // Avoid repeating the exact same visit script back-to-back
    const fresh = candidates.filter((s) => !this.recentVisitIds.includes(s.id));
    const pool = fresh.length > 0 ? fresh : candidates;

    const idx =
      trigger === 'manual'
        ? this.scriptCursor++ % pool.length
        : Math.floor(this.random() * pool.length) % pool.length;
    const chosen = pool[idx];
    this.recentVisitIds = [...this.recentVisitIds.slice(-3), chosen.id];

    const ts = this.now();
    this.lastVisitAt = ts;
    this.lastVisitorId = chosen.visitor;
    this.store.lastActivityAt = ts;
    if (this.store.phase === 'sleeping') {
      this.store.phase = 'idle';
      this.store.statusLabel = '室友串门';
    }

    this.activeVisit = {
      id: chosen.id,
      title: chosen.title,
      hostId: chosen.host,
      visitorId: chosen.visitor,
      turns: chosen.turns,
      stepIndex: 0,
      startedAt: ts,
      stepChangedAt: ts,
    };
    return this.getActiveVisit();
  }

  maybeAutoVisit(trigger = 'idle', probability = null) {
    if (!this.store.settings.autoVisitEnabled || !this.store.settings.showBubbles) return null;
    if (this.activeVisit || this._isBusyOrAsking()) return null;
    const ts = this.now();
    if (this.lastVisitAt > 0 && ts - this.lastVisitAt < this.visitCooldownMs) return null;

    const threshold =
      probability !== null ? probability : trigger === 'idle' ? 0.22 : 0.3;
    if (trigger === 'idle' && ts - this.store.lastActivityAt < 45 * 1000) return null;
    if (this.random() > threshold) return null;
    return this.triggerVisit({ trigger });
  }

  maybeAutoSignature(trigger = 'idle', probability = 0.22) {
    if (!this.store.settings.autoVisitEnabled || !this.store.settings.showBubbles) return false;
    if (this.activeVisit || this.store.override || this._isBusyOrAsking()) return false;
    const ts = this.now();
    if (this.lastSignatureAt > 0 && ts - this.lastSignatureAt < this.signatureCooldownMs) return false;
    if (this.random() > probability) return false;

    this.lastSignatureAt = ts;
    const ch = getCharacter(this.store.settings.activeCharacter);
    const customText = trigger === 'mealtime' && ch.mealtimeSignature ? ch.mealtimeSignature : '';
    this.store.startEasterEgg({ reason: trigger, customText });
    return true;
  }

  advanceVisit() {
    if (!this.activeVisit) return null;
    const ts = this.now();
    if (this.activeVisit.stepIndex + 1 < this.activeVisit.turns.length) {
      this.activeVisit.stepIndex += 1;
      this.activeVisit.stepChangedAt = ts;
      return this.getActiveVisit();
    }
    this.lastVisitorId = this.activeVisit.visitorId;
    this.lastVisitEndedAt = ts;
    this.activeVisit = null;
    return null;
  }

  dismissVisit() {
    const had = Boolean(this.activeVisit);
    if (this.activeVisit) {
      this.lastVisitorId = this.activeVisit.visitorId;
      this.lastVisitEndedAt = this.now();
    }
    this.activeVisit = null;
    return had;
  }

  acceptVisitorShift(explicitVisitorId = '') {
    const ts = this.now();
    let visitorId = '';
    if (this.activeVisit) {
      visitorId = this.activeVisit.visitorId;
    } else if (explicitVisitorId && CHARACTER_IDS.includes(explicitVisitorId)) {
      visitorId = explicitVisitorId;
    } else if (this.lastVisitorId && ts - this.lastVisitEndedAt <= 30 * 1000) {
      visitorId = this.lastVisitorId;
    }
    if (!visitorId || visitorId === this.store.settings.activeCharacter) return false;
    this.activeVisit = null;
    return this.switchCharacter(visitorId, { reason: 'visit-handoff', announce: true });
  }

  getActiveVisit() {
    if (!this.activeVisit) return null;
    const turn = this.activeVisit.turns[this.activeVisit.stepIndex];
    const host = getCharacter(this.activeVisit.hostId);
    const visitor = getCharacter(this.activeVisit.visitorId);
    const isVisitor = turn.speaker === 'visitor';
    return {
      id: this.activeVisit.id,
      title: this.activeVisit.title,
      hostId: host.id,
      hostName: host.name,
      visitorId: visitor.id,
      visitorName: visitor.name,
      visitorAccent: visitor.accent,
      speakerRole: turn.speaker,
      speakerId: isVisitor ? visitor.id : host.id,
      speakerName: isVisitor ? visitor.name : host.name,
      pose: turn.pose,
      text: turn.text,
      stepIndex: this.activeVisit.stepIndex,
      totalSteps: this.activeVisit.turns.length,
    };
  }
}
