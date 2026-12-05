import { describe, it, expect } from 'vitest';
import { coachingWorkoutDuration, restTimerTarget } from './coaching-duration';
const start = new Date('2026-12-01T10:00:00Z');
describe('coaching time evidence', () => {
    it('excludes completion delay but includes ordinary rests within a logged session span', () => { expect(coachingWorkoutDuration({ startedAt: start, completedAt: '2026-12-03T10:00:00Z', exerciseSessions: [{ setLogs: [{ completedAt: '2026-12-01T10:20:00Z' }, { completedAt: '2026-12-01T10:40:00Z' }] }] })).toEqual({ spanSeconds: 2400, reliableSeconds: 2400, reason: null }); });
    it('flags multiday spans, long initial delays and missing activity instead of guessing active time', () => { for (const times of [[], ['2026-12-02T10:00:00Z'], ['2026-12-01T12:00:00Z']]) {
        expect(coachingWorkoutDuration({ startedAt: start, completedAt: '2026-12-03T10:00:00Z', exerciseSessions: [{ setLogs: times.map(completedAt => ({ completedAt })) }] }).reliableSeconds).toBeNull();
    } });
    it('uses configured targets and finite adjustments; never acknowledgement wall time', () => { expect(restTimerTarget({ configuredSeconds: 60, adjustments: [{ seconds: 15 }, { seconds: -5 }, { seconds: 'invalid' }] })).toEqual({ targetSeconds: 70, adjustmentSeconds: 10 }); expect(restTimerTarget({ configuredSeconds: 30, adjustments: [{ seconds: -60 }] }).targetSeconds).toBe(0); expect(restTimerTarget({}).targetSeconds).toBeNull(); });
});
