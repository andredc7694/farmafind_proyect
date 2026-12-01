import { createHash, createHmac } from 'node:crypto';
import type { AccountMessage, AccountMessageDelivery } from '../application/account-messages.js';
import type { MailServiceConfig } from '../../../shared/external-services/config.js';
import type { DailyQuotaStore } from '../../../shared/external-services/daily-quota.js';

type FetchLike = typeof fetch;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

function formatAmzDate(now: Date): { readonly amzDate: string; readonly dateStamp: string } {
  const iso = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function signSesV4(params: {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  host: string;
  path: string;
  body: string;
  now: Date;
}): Record<string, string> {
  const { amzDate, dateStamp } = formatAmzDate(params.now);
  const payloadHash = sha256Hex(params.body);
  const canonicalHeaders = `content-type:application/json\nhost:${params.host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-date';
  const canonicalRequest = ['POST', params.path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${params.region}/ses/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, params.region);
  const kService = hmac(kRegion, 'ses');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    'Content-Type': 'application/json',
    Host: params.host,
    'X-Amz-Date': amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

function buildContent(message: AccountMessage): { readonly subject: string; readonly text: string } {
  const expires = message.expiresAt.toISOString();
  switch (message.kind) {
    case 'VERIFICAR_CORREO':
      return {
        subject: 'FarmaFind — Verifica tu correo electrónico',
        text: `Tu código de verificación es: ${message.code}\nVence: ${expires}\nSi no lo solicitaste, ignora este correo.`,
      };
    case 'RESTABLECER_CLAVE':
      return {
        subject: 'FarmaFind — Restablecer contraseña',
        text: `Tu código para restablecer la contraseña es: ${message.code}\nVence: ${expires}\nSi no lo solicitaste, ignora este correo.`,
      };
    case 'CAMBIO_CORREO':
      return {
        subject: 'FarmaFind — Confirma tu nuevo correo',
        text: `Tu código para confirmar el cambio de correo es: ${message.code}\nVence: ${expires}`,
      };
    case 'INVITACION_PERSONAL':
      return {
        subject: 'FarmaFind — Invitación a equipo de farmacia',
        text: `Has recibido una invitación en FarmaFind. Código de confirmación: ${message.code}\nVence: ${expires}`,
      };
  }
}

export interface SesClientConfig {
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly fromAddress: string;
  readonly dailyLimit: number;
  readonly timeoutMs: number;
}

/** Motivo seguro para métricas y logs; nunca incluye respuesta, destinatario ni código. */
class SesDeliveryFailure extends Error {
  constructor(readonly safeReason: string) {
    super('Entrega SES fallida');
    this.name = 'SesDeliveryFailure';
  }
}

/**
 * Adaptador de correo real vía Amazon SES v2 (sandbox en piloto cerrado: solo destinatarios verificados).
 * Valida cuota diaria compartida en Redis antes de enviar y nunca expone claves ni códigos en errores.
 */
export class SesEmailDelivery implements AccountMessageDelivery {
  constructor(
    private readonly config: SesClientConfig,
    private readonly quota: DailyQuotaStore,
    private readonly transport: FetchLike = fetch,
    private readonly clock: { now(): Date } = { now: () => new Date() }
  ) {
    if (
      !/^[a-z0-9-]+$/u.test(config.region) ||
      !config.accessKeyId ||
      !config.secretAccessKey ||
      !config.fromAddress.includes('@')
    ) {
      throw new Error('Configuración SES inválida');
    }
  }

  async deliver(message: AccountMessage): Promise<void> {
    const decision = await this.quota.consume('mail', 'emails', 1, this.config.dailyLimit);
    if (!decision.allowed) {
      throw new SesDeliveryFailure('QuotaDenied');
    }
    const { subject, text } = buildContent(message);
    const host = `email.${this.config.region}.amazonaws.com`;
    const path = '/v2/email/outbound-emails';
    const body = JSON.stringify({
      FromEmailAddress: this.config.fromAddress,
      Destination: { ToAddresses: [message.to] },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: { Text: { Data: text, Charset: 'UTF-8' } },
        },
      },
    });
    const headers = signSesV4({
      region: this.config.region,
      accessKeyId: this.config.accessKeyId,
      secretAccessKey: this.config.secretAccessKey,
      host,
      path,
      body,
      now: this.clock.now(),
    });
    let response: Response;
    try {
      response = await this.transport(`https://${host}${path}`, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch {
      throw new SesDeliveryFailure('TransportError');
    }
    if (!response.ok) {
      throw new SesDeliveryFailure(`HTTP_${response.status}`);
    }
  }
}

/** Envoltorio con caída automática al buzón simulado sin propagar secretos ni códigos. */
export class FallbackEmailDelivery implements AccountMessageDelivery {
  constructor(
    private readonly primary: AccountMessageDelivery,
    private readonly fallback: AccountMessageDelivery,
    private readonly onFallback: (reason: string) => void = () => undefined
  ) {}

  async deliver(message: AccountMessage): Promise<void> {
    try {
      await this.primary.deliver(message);
    } catch (error) {
      const safeReason = error instanceof SesDeliveryFailure ? error.safeReason :
        error instanceof Error && /^[A-Za-z][A-Za-z0-9]{0,40}$/u.test(error.name) ? error.name : 'MailFallback';
      this.onFallback(safeReason);
      await this.fallback.deliver(message);
    }
  }
}

/** Respaldo de producción: registra la falta de entrega sin incluir destinatario ni código. */
export class LoggedNoopEmailDelivery implements AccountMessageDelivery {
  constructor(private readonly log: () => void = () => console.warn('Correo de cuenta no entregado: respaldo sin buzón')) {}

  async deliver(_message: AccountMessage): Promise<void> {
    this.log();
  }
}

export function selectEmailDelivery(
  config: MailServiceConfig,
  quota: DailyQuotaStore,
  fallback: AccountMessageDelivery,
  transport: FetchLike = fetch,
  onFallback?: (reason: string) => void
): AccountMessageDelivery {
  if (
    config.provider !== 'ses' ||
    !config.awsRegion ||
    !config.awsAccessKeyId ||
    !config.awsSecretAccessKey ||
    !config.fromAddress
  ) {
    return fallback;
  }
  const ses = new SesEmailDelivery(
    {
      region: config.awsRegion,
      accessKeyId: config.awsAccessKeyId,
      secretAccessKey: config.awsSecretAccessKey,
      fromAddress: config.fromAddress,
      dailyLimit: config.dailyLimit,
      timeoutMs: config.timeoutMs,
    },
    quota,
    transport
  );
  return new FallbackEmailDelivery(ses, fallback, onFallback);
}
