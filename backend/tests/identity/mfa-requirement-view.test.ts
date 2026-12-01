import { describe, expect, it, vi } from 'vitest';
import { IdentityUseCases } from '../../src/modules/usuarios/application/identity-use-cases.js';
import type { AuthUnitOfWork, PasswordHasher } from '../../src/modules/usuarios/application/ports.js';
import type { Session, User } from '../../src/modules/usuarios/domain/identity.js';

const now = new Date('2026-11-30T21:00:00Z');
const user: User = {
  id: '07df0654-a73a-4dbf-bb59-c8ebeaad0a2c',
  canonicalEmail: 'revisor@example.invalid',
  passwordHash: 'hash-ok',
  state: 'ACTIVO',
  createdAt: now,
  updatedAt: now,
};

function makeUseCases(mfaState: 'NONE' | 'ENROLL' | 'VERIFY', savedRestriction: Session['restriction'] = null) {
  let storedSession: Session | null = null;
  const uow: AuthUnitOfWork = {
    async run(fn) {
      const users = {
        findByCanonicalEmail: async () => user,
        findByAlias: async () => null,
        findById: async () => user,
        create: async () => user,
      };
      const sessions = {
        save: async (s: Session) => { storedSession = s; },
        findByFingerprint: async () => storedSession ?? {
          id: 's1', userId: user.id, tokenFingerprint: 'f', state: 'VIGENTE',
          idleExpiresAt: new Date(now.getTime() + 60_000), absoluteExpiresAt: new Date(now.getTime() + 3600_000),
          createdAt: now, lastSeenAt: now, revokedAt: null, restriction: savedRestriction,
        },
        touch: async () => {},
        revoke: async () => {},
      };
      const abuse = {
        assessRegistration: async () => ({ allowed: true, retryAfterSeconds: 0 }),
        recordRegistrationAttempt: async () => {},
        assessLogin: async () => ({ allowed: true, retryAfterSeconds: 0 }),
        recordLoginFailure: async () => {},
      };
      const audit = { record: async () => {} };
      const extras = {
        mfa: { requirement: vi.fn(async () => mfaState), beginEnrollment: vi.fn(), load: vi.fn(), complete: vi.fn() },
        credentials: { find: vi.fn(async () => null), consume: vi.fn(async () => false), completePasswordChange: vi.fn() },
        identityAudit: { record: vi.fn() },
        budgets: { assessBudget: vi.fn(), recordBudget: vi.fn() },
      } as unknown as Parameters<Parameters<AuthUnitOfWork['run']>[0]>[4];
      return fn(users, sessions, abuse, audit, extras);
    },
  };
  const hasher: PasswordHasher = { hash: async () => 'h', verify: async (h, p) => h === 'hash-ok' && p === 'Password-Segura-2026!' };
  return new IdentityUseCases(uow, hasher, { now: () => now }, 'dummy');
}

describe('F08.2 · mfaRequirement en SessionView (login y session)', () => {
  it('cuenta de plataforma sin 2FA devuelve mfaRequirement=ENROLL sin restricción', async () => {
    const uc = makeUseCases('ENROLL');
    const logged = await uc.login(user.canonicalEmail, 'Password-Segura-2026!', '127.0.0.1');
    expect(logged.view.mfaRequirement).toBe('ENROLL');
    expect(logged.view.restriction).toBeUndefined();
    const view = await uc.session(logged.secret);
    expect(view.mfaRequirement).toBe('ENROLL');
  });

  it('cuenta de plataforma con 2FA devuelve VERIFY en login (MFA_PENDIENTE) y ACTIVE cuando ya verificó', async () => {
    const uc = makeUseCases('VERIFY');
    const logged = await uc.login(user.canonicalEmail, 'Password-Segura-2026!', '127.0.0.1');
    expect(logged.view.restriction).toBe('MFA_PENDIENTE');
    expect(logged.view.mfaRequirement).toBe('VERIFY');

    const verifiedUc = makeUseCases('VERIFY', null);
    const activeView = await verifiedUc.session('a'.repeat(64));
    expect(activeView.restriction).toBeUndefined();
    expect(activeView.mfaRequirement).toBe('ACTIVE');
  });

  it('cuenta sin rol de plataforma omite mfaRequirement', async () => {
    const uc = makeUseCases('NONE');
    const logged = await uc.login(user.canonicalEmail, 'Password-Segura-2026!', '127.0.0.1');
    expect(logged.view.mfaRequirement).toBeUndefined();
    const view = await uc.session(logged.secret);
    expect(view.mfaRequirement).toBeUndefined();
  });
});
