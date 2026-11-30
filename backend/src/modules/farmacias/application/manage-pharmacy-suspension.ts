import { randomUUID } from 'node:crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface PlatformPharmacyItem {
  readonly id: string;
  readonly nombrePublico: string;
  readonly estado: 'ACTIVA' | 'INACTIVA';
  readonly canSuspend: boolean;
  readonly canReactivate: boolean;
}

export interface PharmacyStatusAuditItem {
  readonly id: string;
  readonly farmaciaId: string;
  readonly accion: 'SUSPENDER' | 'REACTIVAR';
  readonly estadoAnterior: 'ACTIVA' | 'INACTIVA';
  readonly estadoNuevo: 'ACTIVA' | 'INACTIVA';
  readonly motivo: string;
  readonly reservasCanceladas: number;
  readonly ocurridoEn: string;
}

export interface OwnerPharmacyStatus {
  readonly farmaciaId: string;
  readonly nombrePublico: string;
  readonly estado: 'ACTIVA' | 'INACTIVA';
  readonly historial: readonly PharmacyStatusAuditItem[];
}

export interface SuspendPharmacyResult {
  readonly auditoriaId: string;
  readonly estadoNuevo: 'INACTIVA';
  readonly reservasCanceladas: number;
}

export interface ReactivatePharmacyResult {
  readonly auditoriaId: string;
  readonly estadoNuevo: 'ACTIVA';
}

export interface PharmacySuspensionRepository {
  listForPlatform(secret: string): Promise<readonly PlatformPharmacyItem[]>;
  suspend(secret: string, pharmacyId: string, reason: string, correlationId: string): Promise<SuspendPharmacyResult>;
  reactivate(secret: string, pharmacyId: string, reason: string, correlationId: string): Promise<ReactivatePharmacyResult>;
  historyForPlatform(secret: string, pharmacyId: string): Promise<readonly PharmacyStatusAuditItem[]>;
  ownerStatus(secret: string, pharmacyId: string): Promise<OwnerPharmacyStatus | null>;
  listOwnerSuspended(secret: string): Promise<readonly OwnerPharmacyStatus[]>;
}

export interface SearchCacheInvalidator {
  invalidate(): Promise<void>;
}

function validateReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < 8 || trimmed.length > 500) {
    throw new Error('Entrada no válida');
  }
  return trimmed;
}

export class ManagePharmacySuspension {
  constructor(
    private readonly repository: PharmacySuspensionRepository,
    private readonly invalidator?: SearchCacheInvalidator
  ) {}

  async listForPlatform(secret: string): Promise<readonly PlatformPharmacyItem[]> {
    return this.repository.listForPlatform(secret);
  }

  async suspend(secret: string, pharmacyId: string, reason: string): Promise<SuspendPharmacyResult> {
    if (!UUID_RE.test(pharmacyId)) throw new Error('Entrada no válida');
    const cleanReason = validateReason(reason);
    const result = await this.repository.suspend(secret, pharmacyId, cleanReason, randomUUID());
    await this.invalidator?.invalidate().catch(() => undefined);
    return result;
  }

  async reactivate(secret: string, pharmacyId: string, reason: string): Promise<ReactivatePharmacyResult> {
    if (!UUID_RE.test(pharmacyId)) throw new Error('Entrada no válida');
    const cleanReason = validateReason(reason);
    const result = await this.repository.reactivate(secret, pharmacyId, cleanReason, randomUUID());
    await this.invalidator?.invalidate().catch(() => undefined);
    return result;
  }

  async historyForPlatform(secret: string, pharmacyId: string): Promise<readonly PharmacyStatusAuditItem[]> {
    if (!UUID_RE.test(pharmacyId)) throw new Error('Entrada no válida');
    return this.repository.historyForPlatform(secret, pharmacyId);
  }

  async ownerStatus(secret: string, pharmacyId: string): Promise<OwnerPharmacyStatus> {
    if (!UUID_RE.test(pharmacyId)) throw new Error('Entrada no válida');
    const status = await this.repository.ownerStatus(secret, pharmacyId);
    if (!status) throw new Error('No visible');
    return status;
  }

  async listOwnerSuspended(secret: string): Promise<readonly OwnerPharmacyStatus[]> {
    return this.repository.listOwnerSuspended(secret);
  }
}
