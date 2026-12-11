import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StateStore } from '../sidecars/pet-host/state-store.mjs';
import { SocialEngine } from '../sidecars/pet-host/social-engine.mjs';
import { getTimeOfDayCharacter } from '../sidecars/pet-host/characters-catalog.mjs';

describe('SocialEngine: manual switching, rotation rules, and visit mini-theaters', () => {
  it('defaults to manual mode and never force-switches by model or turns', () => {
    let clock = 1_000_000;
    const store = new StateStore({ now: () => clock });
    const social = new SocialEngine(store, { now: () => clock, random: () => 0.99 });

    assert.equal(store.settings.activeCharacter, 'claude');
    assert.equal(store.settings.rotationMode, 'manual');

    // Model changes and completed turns must NOT auto-switch in manual mode
    store.ingestHookEvent({ hookEventName: 'PreInvocation', modelName: 'gemini-4-neon' });
    social.onTurnCompleted();
    clock += 60 * 60 * 1000;
    social.tick();
    assert.equal(store.settings.activeCharacter, 'claude');

    // Manual switch works immediately
    assert.equal(social.switchCharacter('deepseek'), true);
    assert.equal(store.settings.activeCharacter, 'deepseek');
  });

  it('rotates on completed turns and time interval when configured', () => {
    let clock = 2_000_000;
    const store = new StateStore({ now: () => clock });
    const social = new SocialEngine(store, { now: () => clock, random: () => 0.99 });

    // Turns mode: rotate every 2 turns
    store.updateSettings({ rotationMode: 'turns', rotationTurns: 2, activeCharacter: 'claude' });
    assert.equal(social.onTurnCompleted().rotated, false);
    assert.equal(store.settings.activeCharacter, 'claude');
    const second = social.onTurnCompleted();
    assert.equal(second.rotated, true);
    assert.equal(store.settings.activeCharacter, 'gemini');
    assert.ok(store.bubble?.text.includes('→'));

    // Interval mode: rotate after 10 minutes
    store.updateSettings({ rotationMode: 'interval', rotationIntervalMin: 10 });
    clock += 10 * 60 * 1000 + 100;
    social.tick();
    assert.equal(store.settings.activeCharacter, 'gpt');
  });

  it('maps time_of_day shifts across the 4 roommates', () => {
    assert.equal(getTimeOfDayCharacter(new Date('2026-12-10T08:30:00')), 'claude');
    assert.equal(getTimeOfDayCharacter(new Date('2026-12-10T13:15:00')), 'deepseek');
    assert.equal(getTimeOfDayCharacter(new Date('2026-12-10T19:45:00')), 'gpt');
    assert.equal(getTimeOfDayCharacter(new Date('2026-12-10T23:30:00')), 'gemini');
    assert.equal(getTimeOfDayCharacter(new Date('2026-12-10T02:15:00')), 'gemini');
  });

  it('plays dual-character visit scripts and supports one-click shift handoff', () => {
    let clock = 5_000_000;
    const store = new StateStore({ now: () => clock });
    const social = new SocialEngine(store, { now: () => clock, random: () => 0.1 });

    const visit = social.triggerVisit({ visitorId: 'gemini', trigger: 'manual' });
    assert.ok(visit);
    assert.equal(visit.hostId, 'claude');
    assert.equal(visit.visitorId, 'gemini');
    assert.equal(visit.stepIndex, 0);
    assert.ok(visit.totalSteps >= 2);

    // Advance turn
    const turn2 = social.advanceVisit();
    assert.equal(turn2.stepIndex, 1);

    // One-click "换她值班" hands shift to visitor and closes visit
    assert.equal(social.acceptVisitorShift(), true);
    assert.equal(store.settings.activeCharacter, 'gemini');
    assert.equal(social.getActiveVisit(), null);
  });

  it('supports grace shift handoff after visit ends and autonomous mealtime/idle easter eggs', () => {
    // 12:15 local time -> mealtime window
    let clock = new Date(2026, 11, 11, 12, 15, 0).getTime();
    const store = new StateStore({ now: () => clock });
    const social = new SocialEngine(store, { now: () => clock, random: () => 0.1 });

    social.triggerVisit({ visitorId: 'gpt', trigger: 'manual' });
    social.dismissVisit();
    // Even right after visit ends, clicking shift with visitorId still hands shift smoothly
    assert.equal(social.acceptVisitorShift('gpt'), true);
    assert.equal(store.settings.activeCharacter, 'gpt');

    // Advance 40s idle during mealtime -> auto triggers mealtime signature easter egg
    store.updateSettings({ activeCharacter: 'deepseek' });
    clock += 40 * 1000;
    assert.equal(social.tick(), true);
    assert.equal(store.getActivePose(), 'signature');
    assert.ok(store.bubble?.text.includes('白米饭'));
  });
});
