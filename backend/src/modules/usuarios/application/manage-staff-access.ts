import { mapStaffDatabaseError, runAuthorizedStaff } from './staff-errors.js';
import { deliverAfterCommit, type AccountMessageDelivery } from './account-messages.js';
import type { InvitationOutcome, InvitationRow, MyInvitationRow, StaffTransaction, StaffUnitOfWork } from './ports.js';
import { canonicalEmail } from './registration.js';
import { validateRequestedCapabilities } from '../domain/staff-policy.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireId(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error('Entrada inválida');
  return value;
}

/** Invitaciones, permisos delegados y respuestas del destinatario (F011-FR-004–007). */
export class ManageStaffAccess {
  constructor(private readonly transactions: StaffUnitOfWork,
    private readonly delivery?: AccountMessageDelivery,
    private readonly appUrl = '',
    private readonly clock: { now(): Date } = { now: () => new Date() }) {}

  private manage<T>(secret: string, pharmacyId: string, work: (transaction: StaffTransaction) => Promise<T>): Promise<T> {
    return runAuthorizedStaff(this.transactions, secret, pharmacyId, transaction => work(transaction));
  }

  /**
   * Nunca indica si la cuenta existe. El correo sale después de confirmar la transacción; si falla,
   * la invitación se conserva. Repetir una invitación pendiente vuelve a enviar el correo.
   */
  async invite(secret: string, pharmacyId: string, email: unknown, ip?: string): Promise<InvitationOutcome> {
    const canonical = canonicalEmail(email);
    const { outcome, pharmacyName } = await this.manage(secret, pharmacyId,
      transaction => transaction.inviteStaff(pharmacyId, canonical));
    if (this.delivery && (outcome === 'CREADA' || outcome === 'YA_PENDIENTE')) {
      void deliverAfterCommit(this.delivery, { kind: 'INVITACION_PERSONAL', to: canonical, code: '', pharmacyName,
        link: `${this.appUrl}/identity`, expiresAt: new Date(this.clock.now().getTime() + 7 * 86_400_000),
        ...(ip ? { sourceIp: ip } : {}) });
    }
    return outcome;
  }

  listInvitations(secret: string, pharmacyId: string): Promise<readonly InvitationRow[]> {
    return this.manage(secret, pharmacyId, transaction => transaction.listInvitations(pharmacyId));
  }

  revokeInvitation(secret: string, pharmacyId: string, invitationId: unknown): Promise<void> {
    const id = requireId(invitationId);
    return this.manage(secret, pharmacyId, transaction => transaction.revokeInvitation(pharmacyId, id));
  }

  setCapabilities(secret: string, pharmacyId: string, membershipId: unknown, capabilities: unknown): Promise<void> {
    const id = requireId(membershipId);
    const codes = validateRequestedCapabilities(capabilities);
    return this.manage(secret, pharmacyId, transaction => transaction.setStaffCapabilities(pharmacyId, id, codes));
  }

  listMine(secret: string): Promise<readonly MyInvitationRow[]> {
    return this.transactions.runStaff(secret, async transaction => {
      try { return await transaction.listMyInvitations(); } catch (error) { throw mapStaffDatabaseError(error); }
    });
  }

  accept(secret: string, invitationId: unknown): Promise<void> {
    const id = requireId(invitationId);
    return this.transactions.runStaff(secret, async transaction => {
      try { await transaction.acceptInvitation(id); } catch (error) { throw mapStaffDatabaseError(error); }
    });
  }

  decline(secret: string, invitationId: unknown): Promise<void> {
    const id = requireId(invitationId);
    return this.transactions.runStaff(secret, async transaction => {
      try { await transaction.declineInvitation(id); } catch (error) { throw mapStaffDatabaseError(error); }
    });
  }
}
