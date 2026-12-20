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

const RATE_LIMITED_KINDS = new Set<AccountMessage['kind']>([
  'VERIFICAR_CORREO',
  'RESTABLECER_CLAVE',
  'CAMBIO_CORREO',
  'INVITACION_PERSONAL',
]);

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatFromAddress(address: string): string {
  const trimmed = address.trim();
  return trimmed.includes('<') ? trimmed : `FarmaFind <${trimmed}>`;
}

export function formatPeruDateTime(date: Date): string {
  const formatted = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${formatted} (hora de Perú)`;
}

function buildHtml(params: { title: string; intro: string; code: string; expiresPeru: string; note?: string }): string {
  const title = escapeHtml(params.title);
  const intro = escapeHtml(params.intro);
  const code = escapeHtml(params.code);
  const expiresPeru = escapeHtml(params.expiresPeru);
  const note = params.note ? `<p style="margin:16px 0 0;font-size:13px;color:#475569;">${escapeHtml(params.note)}</p>` : '';
  return [
    '<!DOCTYPE html>',
    '<html lang="es"><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">',
    '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;">',
    '<p style="margin:0 0 12px;font-size:14px;font-weight:700;color:#0f766e;">FarmaFind</p>',
    `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a;">${title}</h1>`,
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#334155;">${intro}</p>`,
    `<div style="padding:14px 16px;background:#f1f5f9;border-radius:8px;font-family:Consolas,Menlo,monospace;font-size:16px;font-weight:700;letter-spacing:0.5px;word-break:break-all;color:#0f172a;">${code}</div>`,
    `<p style="margin:16px 0 0;font-size:14px;color:#334155;"><strong>Vence:</strong> ${expiresPeru}</p>`,
    note,
    '</div></body></html>',
  ].join('');
}

function buildInvitationHtml(params: { intro: string; steps: string; link: string; expiresPeru: string }): string {
  const link = escapeHtml(params.link);
  return [
    '<!DOCTYPE html>',
    '<html lang="es"><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">',
    '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;">',
    '<p style="margin:0 0 12px;font-size:14px;font-weight:700;color:#0f766e;">FarmaFind</p>',
    '<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a;">Invitación a equipo de farmacia</h1>',
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#334155;">${escapeHtml(params.intro)}</p>`,
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#334155;">${escapeHtml(params.steps)}</p>`,
    link ? `<p style="margin:0 0 16px;font-size:15px;"><a href="${link}">Abrir FarmaFind</a></p>` : '',
    `<p style="margin:0;font-size:14px;color:#334155;"><strong>Vence:</strong> ${escapeHtml(params.expiresPeru)}</p>`,
    '<p style="margin:16px 0 0;font-size:13px;color:#475569;">Si no esperabas esta invitación, ignora este correo.</p>',
    '</div></body></html>',
  ].join('');
}

function buildContent(message: AccountMessage): { readonly subject: string; readonly text: string; readonly html: string } {
  const expiresPeru = formatPeruDateTime(message.expiresAt);
  switch (message.kind) {
    case 'VERIFICAR_CORREO':
      return {
        subject: 'FarmaFind — Verifica tu correo electrónico',
        text: `Tu código de verificación es: ${message.code}\nVence: ${expiresPeru}\nSi no lo solicitaste, ignora este correo.`,
        html: buildHtml({
          title: 'Verifica tu correo electrónico',
          intro: 'Usa el siguiente código de un solo uso para confirmar tu correo en FarmaFind:',
          code: message.code,
          expiresPeru,
          note: 'Si no lo solicitaste, puedes ignorar este correo de forma segura.',
        }),
      };
    case 'RESTABLECER_CLAVE':
      return {
        subject: 'FarmaFind — Restablecer contraseña',
        text: `Tu código para restablecer la contraseña es: ${message.code}\nVence: ${expiresPeru}\nSi no lo solicitaste, ignora este correo.`,
        html: buildHtml({
          title: 'Restablecer contraseña',
          intro: 'Usa el siguiente código de un solo uso para definir una nueva contraseña en FarmaFind:',
          code: message.code,
          expiresPeru,
          note: 'Si no lo solicitaste, ignora este correo; tu contraseña actual no cambiará.',
        }),
      };
    case 'CAMBIO_CORREO':
      return {
        subject: 'FarmaFind — Confirma tu nuevo correo',
        text: `Tu código para confirmar el cambio de correo es: ${message.code}\nVence: ${expiresPeru}`,
        html: buildHtml({
          title: 'Confirma tu nuevo correo',
          intro: 'Usa el siguiente código de un solo uso para confirmar el cambio de correo en FarmaFind:',
          code: message.code,
          expiresPeru,
          note: 'Si no solicitaste este cambio, ignora este correo.',
        }),
      };
    case 'INVITACION_PERSONAL': {
      const pharmacy = message.pharmacyName ?? 'Una farmacia';
      const intro = `${pharmacy} te invitó a unirte a su equipo en FarmaFind.`;
      const steps = 'Para aceptar: inicia sesión, o crea una cuenta con este mismo correo y verifícalo en Mi perfil. Después abre «Mis invitaciones» en Mi perfil.';
      const link = message.link ?? '';
      return {
        subject: 'FarmaFind — Invitación a equipo de farmacia',
        text: `${intro}\n${steps}\n${link}\nVence: ${expiresPeru}\nSi no esperabas esta invitación, ignora este correo.`,
        html: buildInvitationHtml({ intro, steps, link, expiresPeru }),
      };
    }
  }
}

export interface SesClientConfig {
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly fromAddress: string;
  readonly replyToAddress?: string | null;
  readonly configurationSetName?: string | null;
  readonly dailyLimit: number;
  readonly destinationCooldownSeconds?: number;
  readonly destinationHourlyLimit?: number;
  readonly ipHourlyLimit?: number;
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
 * Adaptador de correo real vía Amazon SES v2 (multipart texto + HTML, horario de Perú).
 * Aplica límites en Redis (enfriamiento 60 s por destino, tope por hora por destino e IP y cuota diaria),
 * siempre fail-closed y sin exponer claves, correos ni códigos en logs o errores.
 */
export class SesEmailDelivery implements AccountMessageDelivery {
  private readonly destinationCooldownSeconds: number;
  private readonly destinationHourlyLimit: number;
  private readonly ipHourlyLimit: number;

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
      !config.fromAddress.includes('@') ||
      (config.replyToAddress && (!config.replyToAddress.includes('@') || /\s/u.test(config.replyToAddress))) ||
      (config.configurationSetName && !/^[A-Za-z0-9_-]{1,64}$/u.test(config.configurationSetName))
    ) {
      throw new Error('Configuración SES inválida');
    }
    this.destinationCooldownSeconds = config.destinationCooldownSeconds ?? 60;
    this.destinationHourlyLimit = config.destinationHourlyLimit ?? 5;
    this.ipHourlyLimit = config.ipHourlyLimit ?? 10;
  }

  async deliver(message: AccountMessage): Promise<void> {
    if (RATE_LIMITED_KINDS.has(message.kind)) {
      const destHash = sha256Hex(message.to.trim().toLowerCase()).slice(0, 32);
      // Las invitaciones tienen su propio cupo por destino: no bloquean el código de verificación posterior.
      const scope = message.kind === 'INVITACION_PERSONAL' ? 'mail_inv' : 'mail';
      const cooldownOk = await this.quota.acquireCooldown(`${scope}_dest`, destHash, this.destinationCooldownSeconds);
      if (!cooldownOk) {
        throw new SesDeliveryFailure('DestinationCooldown');
      }
      const destHourlyOk = await this.quota.consumeWindow(`${scope}_dest_1h`, destHash, 3_600, this.destinationHourlyLimit);
      if (!destHourlyOk) {
        throw new SesDeliveryFailure('DestinationHourlyLimit');
      }
      if (message.sourceIp) {
        const ipHash = sha256Hex(message.sourceIp.trim()).slice(0, 32);
        const ipHourlyOk = await this.quota.consumeWindow('mail_ip_1h', ipHash, 3_600, this.ipHourlyLimit);
        if (!ipHourlyOk) {
          throw new SesDeliveryFailure('IpHourlyLimit');
        }
      }
    }

    const decision = await this.quota.consume('mail', 'emails', 1, this.config.dailyLimit);
    if (!decision.allowed) {
      throw new SesDeliveryFailure('QuotaDenied');
    }
    const { subject, text, html } = buildContent(message);
    const host = `email.${this.config.region}.amazonaws.com`;
    const path = '/v2/email/outbound-emails';
    const payload: Record<string, unknown> = {
      FromEmailAddress: formatFromAddress(this.config.fromAddress),
      Destination: { ToAddresses: [message.to] },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: {
            Text: { Data: text, Charset: 'UTF-8' },
            Html: { Data: html, Charset: 'UTF-8' },
          },
        },
      },
    };
    if (this.config.replyToAddress) {
      payload.ReplyToAddresses = [this.config.replyToAddress];
    }
    if (this.config.configurationSetName) {
      payload.ConfigurationSetName = this.config.configurationSetName;
    }
    const body = JSON.stringify(payload);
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
      replyToAddress: config.replyToAddress,
      configurationSetName: config.configurationSetName,
      dailyLimit: config.dailyLimit,
      destinationCooldownSeconds: config.destinationCooldownSeconds,
      destinationHourlyLimit: config.destinationHourlyLimit,
      ipHourlyLimit: config.ipHourlyLimit,
      timeoutMs: config.timeoutMs,
    },
    quota,
    transport
  );
  return new FallbackEmailDelivery(ses, fallback, onFallback);
}
