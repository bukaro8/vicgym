import { describe, it, expect, vi } from 'vitest';
import { getCoachingProfile, saveCoachingProfile } from './coaching-profile';
import { emptyCoachingProfile } from '@/lib/coaching-profile';
const actor = { id: 'admin', email: 'admin@example.invalid', role: 'ADMIN' } as const;
describe('administrator coaching profile persistence', () => {
    it('blocks non-admins before any database access', async () => { const user = { ...actor, role: 'USER' } as const; await expect(getCoachingProfile({} as never, user, 't')).rejects.toThrow('Administrator'); await expect(saveCoachingProfile({} as never, user, 't', {}, null)).rejects.toThrow('Administrator'); });
    it('creates missing profiles without completing onboarding or assigning a programme', async () => {
        const now = new Date();
        const tx = { user: { findUnique: vi.fn().mockResolvedValue({ role: 'USER' }) }, onboardingProfile: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn().mockImplementation(({ create }) => ({ ...create, updatedAt: now })) }, equipment: { count: vi.fn().mockResolvedValue(0) }, exercise: { count: vi.fn().mockResolvedValue(0) } };
        const db = { $transaction: (f: (t: typeof tx) => unknown) => f(tx) };
        const result = await saveCoachingProfile(db as never, actor, 't', { ...emptyCoachingProfile, trainingObjectives: 'Maintain strength', experience: 'EXPERIENCED', trainingDaysPerWeek: 4, sessionLengthMinutes: 75, limitationsStatus: 'NONE' }, null);
        expect(result.readiness.readyForGeneration).toBe(true);
        const { create, update } = tx.onboardingProfile.upsert.mock.calls[0][0];
        expect(create.path).toBe('FULLY_PERSONALISED');
        expect(create.completedAt).toBeUndefined();
        expect(update).not.toHaveProperty('completedAt');
        expect(update).not.toHaveProperty('path');
        expect(update.coachingUpdatedById).toBe(actor.id);
    });
    it('rejects stale edits before persisting', async () => { const tx = { user: { findUnique: vi.fn().mockResolvedValue({ role: 'USER' }) }, onboardingProfile: { findUnique: vi.fn().mockResolvedValue({ updatedAt: new Date() }), upsert: vi.fn() } }; await expect(saveCoachingProfile({ $transaction: (f: (t: typeof tx) => unknown) => f(tx) } as never, actor, 't', emptyCoachingProfile, null)).rejects.toThrow('changed'); expect(tx.onboardingProfile.upsert).not.toHaveBeenCalled(); });
});
