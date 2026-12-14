import type { NameCorrectionRisk } from '@prisma/client';

const minutes = (name: string, fallback: number) => {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > 525600) throw new Error('Invalid ' + name);
  return value * 60_000;
};

export function correctionPolicy() {
  const failures = Number(process.env.SCTN_CORRECTION_FAILURE_THRESHOLD ?? 3);
  if (!Number.isSafeInteger(failures) || failures < 1 || failures > 100) {
    throw new Error('Invalid SCTN_CORRECTION_FAILURE_THRESHOLD');
  }
  return {
    freshMs: minutes('SCTN_CORRECTION_FRESH_MIN', 15),
    failuresMs: minutes('SCTN_CORRECTION_FAILURE_WINDOW_MIN', 30),
    recoveryMs: minutes('SCTN_CORRECTION_RECOVERY_WINDOW_MIN', 1440),
    deviceMs: minutes('SCTN_CORRECTION_DEVICE_WINDOW_MIN', 129600),
    attemptMs: minutes('SCTN_CORRECTION_ATTEMPT_MIN', 30),
    permissionMs: minutes('SCTN_CORRECTION_PERMISSION_MIN', 10),
    challengeMs: minutes('SCTN_CORRECTION_CHALLENGE_MIN', 3),
    failures
  };
}

export const riskOrder: Record<NameCorrectionRisk, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

export function assessCorrectionRisk(signals: {
  now: number;
  authenticatedAt: number;
  device: 'recognized' | 'unfamiliar' | 'unavailable';
  failures: number;
  recoveredAt?: number;
  networkChanged: boolean;
}, policy = correctionPolicy()): { risk: NameCorrectionRisk; reasons: string[] } {
  const reasons: string[] = [];
  const recentRecovery = signals.recoveredAt !== undefined &&
    signals.now - signals.recoveredAt <= policy.recoveryMs;
  const repeatedFailures = signals.failures >= policy.failures;
  const stale = signals.now - signals.authenticatedAt >= policy.freshMs;
  if (recentRecovery) reasons.push('RECENT_ACCOUNT_RECOVERY');
  if (signals.device === 'unfamiliar') reasons.push('UNFAMILIAR_DEVICE');
  if (signals.device === 'unavailable') reasons.push('DEVICE_HISTORY_UNAVAILABLE');
  if (repeatedFailures) reasons.push('REPEATED_LOGIN_FAILURES');
  if (stale) reasons.push('STALE_AUTHENTICATION');
  if (signals.networkChanged) reasons.push('NETWORK_CHANGED');
  if (recentRecovery || (signals.device === 'unfamiliar' && repeatedFailures)) {
    return { risk: 'HIGH', reasons };
  }
  if (signals.device !== 'recognized' || stale) return { risk: 'MEDIUM', reasons };
  return { risk: 'LOW', reasons };
}

