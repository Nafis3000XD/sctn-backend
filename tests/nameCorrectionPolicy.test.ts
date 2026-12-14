import { describe, expect, it } from 'vitest';
import { assessCorrectionRisk } from '../src/utils/nameCorrectionPolicy';

const policy = {
  freshMs: 600, failuresMs: 1000, recoveryMs: 300, deviceMs: 10_000,
  attemptMs: 1800, permissionMs: 600, challengeMs: 180, failures: 3
};

const baseline = {
  now: 1000, authenticatedAt: 401, device: 'recognized' as const,
  failures: 0, networkChanged: false
};

describe('name correction risk', () => {
  it('treats a network change on a recognized device as a weak signal', () => {
    expect(assessCorrectionRisk({ ...baseline, networkChanged: true }, policy))
      .toEqual({ risk: 'LOW', reasons: ['NETWORK_CHANGED'] });
  });
  it('requires a password exactly when the fresh-authentication window ends', () => {
    expect(assessCorrectionRisk(baseline, policy).risk).toBe('LOW');
    expect(assessCorrectionRisk({ ...baseline, authenticatedAt: 400 }, policy))
      .toEqual({ risk: 'MEDIUM', reasons: ['STALE_AUTHENTICATION'] });
  });
  it('handles unavailable history and applies the failure threshold to unfamiliar devices', () => {
    expect(assessCorrectionRisk({ ...baseline, device: 'unavailable' }, policy).risk).toBe('MEDIUM');
    expect(assessCorrectionRisk({ ...baseline, device: 'unfamiliar', failures: 2 }, policy).risk).toBe('MEDIUM');
    expect(assessCorrectionRisk({ ...baseline, device: 'unfamiliar', failures: 3 }, policy))
      .toEqual({ risk: 'HIGH', reasons: ['UNFAMILIAR_DEVICE', 'REPEATED_LOGIN_FAILURES'] });
  });
  it('prioritizes recent recovery over stale authentication through the recovery boundary', () => {
    expect(assessCorrectionRisk({ ...baseline, authenticatedAt: 300, recoveredAt: 700 }, policy))
      .toEqual({ risk: 'HIGH', reasons: ['RECENT_ACCOUNT_RECOVERY', 'STALE_AUTHENTICATION'] });
    expect(assessCorrectionRisk({ ...baseline, recoveredAt: 699 }, policy).risk).toBe('LOW');
  });
});

