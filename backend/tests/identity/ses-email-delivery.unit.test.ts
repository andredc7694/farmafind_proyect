import { describe, expect, it, vi } from 'vitest';
import type { AccountMessage, AccountMessageDelivery } from '../../src/modules/usuarios/application/account-messages.js';
import { LoggedNoopEmailDelivery, selectEmailDelivery } from '../../src/modules/usuarios/infrastructure/ses-email-delivery.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { InMemoryDailyQuotaStore, RedisDailyQuotaStore } from '../../src/shared/external-services/daily-quota.js';

const sampleMessage: AccountMessage = {
  kind: 'INVITACION_PERSONAL',
  to: 'piloto@example.invalid',
  code: 'SECRETO-UNICO-987654',
  expiresAt: new Date('2026-12-01T00:00:00Z'),
};

describe('Spec 030 — SesEmailDelivery y caída automática a simulado (T004-T006)', () => {
  it('la invitación nombra la farmacia y los pasos, escapa HTML, no lleva código y no bloquea el código posterior', async () => {
    const transport = vi.fn().mockImplementation(async () => new Response('{}', { status: 200 }));
    const cfg = loadExternalServicesConfig({ FARMAFIND_MAIL_PROVIDER: 'ses', AWS_REGION: 'us-east-1',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001', AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.example' });
    const logs: string[] = [];
    const delivery = selectEmailDelivery(cfg.mail, new InMemoryDailyQuotaStore(),
      new LoggedNoopEmailDelivery(() => logs.push('x')), transport as unknown as typeof fetch);
    await delivery.deliver({ ...sampleMessage, code: '', pharmacyName: 'Botica <Prueba>', link: 'https://farmafind.example/identity' });
    const content = JSON.parse(transport.mock.calls[0][1].body).Content.Simple;
    expect(content.Body.Text.Data).toContain('Botica <Prueba> te invitó');
    expect(content.Body.Text.Data).toContain('Mis invitaciones');
    expect(content.Body.Text.Data).toContain('https://farmafind.example/identity');
    expect(content.Body.Text.Data).not.toMatch(/token|código/i);
    expect(content.Body.Html.Data).toContain('Botica &lt;Prueba&gt;');
    await delivery.deliver({ ...sampleMessage, kind: 'VERIFICAR_CORREO' });
    expect(transport).toHaveBeenCalledTimes(2);
    await delivery.deliver(sampleMessage); // enfriamiento por destino también para invitaciones
    expect(transport).toHaveBeenCalledTimes(2);
    expect(logs).toEqual(['x']);
  });

  it('con SES y sin buzón envía los mensajes de perfil y recuperación; el respaldo registra sin datos privados', async () => {
    const logs: string[] = [];
    const fallback = new LoggedNoopEmailDelivery(() => logs.push('Correo de cuenta no entregado'));
    const transport = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }));
    const cfg = loadExternalServicesConfig({
      FARMAFIND_MAIL_PROVIDER: 'ses', AWS_REGION: 'us-east-1',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001',
      AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.example',
    });
    const delivery = selectEmailDelivery(cfg.mail, new InMemoryDailyQuotaStore(), fallback,
      transport as unknown as typeof fetch);
    const targets = [
      { kind: 'CAMBIO_CORREO' as const, to: 'cambio@example.invalid' },
      { kind: 'RESTABLECER_CLAVE' as const, to: 'reset@example.invalid' },
    ];
    for (const target of targets) {
      await delivery.deliver({ ...sampleMessage, ...target });
    }
    expect(transport).toHaveBeenCalledTimes(2);
    expect(transport.mock.calls.map(([, init]) => JSON.parse(init.body).Destination.ToAddresses[0]))
      .toEqual(['cambio@example.invalid', 'reset@example.invalid']);
    expect(logs).toHaveLength(0);

    await delivery.deliver({ ...sampleMessage, kind: 'VERIFICAR_CORREO', to: 'verify@example.invalid' });
    expect(logs).toEqual(['Correo de cuenta no entregado']);
    expect(logs.join(' ')).not.toContain(sampleMessage.to);
    expect(logs.join(' ')).not.toContain(sampleMessage.code);
  });

  it('en modo mock por defecto usa el buzón simulado con 0 llamadas HTTP', async () => {
    const delivered: AccountMessage[] = [];
    const fallback: AccountMessageDelivery = { deliver: async m => { delivered.push(m); } };
    const transport = vi.fn();
    const cfg = loadExternalServicesConfig({});
    const delivery = selectEmailDelivery(cfg.mail, new InMemoryDailyQuotaStore(), fallback, transport as unknown as typeof fetch);

    await delivery.deliver(sampleMessage);
    expect(transport).not.toHaveBeenCalled();
    expect(delivered).toHaveLength(1);
    expect(delivered[0].kind).toBe('INVITACION_PERSONAL');
  });

  it('envía vía SES v2 con firma AWS SigV4 y cae a simulado al agotar cuota diaria o fallar red/HTTP', async () => {
    const deliveredFallback: AccountMessage[] = [];
    const reasons: string[] = [];
    const fallback: AccountMessageDelivery = { deliver: async m => { deliveredFallback.push(m); } };
    const transport = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ MessageId: 'ses-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response('throttled', { status: 429 }));

    const cfg = loadExternalServicesConfig({
      FARMAFIND_MAIL_PROVIDER: 'ses',
      AWS_REGION: 'us-east-1',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001',
      AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.example',
      FARMAFIND_MAIL_DAILY_LIMIT: '2',
      FARMAFIND_MAIL_TIMEOUT_MS: '2000',
    });
    const quota = new InMemoryDailyQuotaStore();
    const delivery = selectEmailDelivery(
      cfg.mail,
      quota,
      fallback,
      transport as unknown as typeof fetch,
      reason => reasons.push(reason)
    );

    // 1) Éxito SES (un destino distinto por envío: cada destino tiene enfriamiento)
    await delivery.deliver(sampleMessage);
    expect(transport).toHaveBeenCalledTimes(1);
    const [url, init] = transport.mock.calls[0];
    expect(url).toBe('https://email.us-east-1.amazonaws.com/v2/email/outbound-emails');
    expect((init.headers as Record<string, string>).Authorization).toContain('AWS4-HMAC-SHA256');
    expect(deliveredFallback).toHaveLength(0);

    // 2) Error 429 -> cae automáticamente a simulado sin filtrar secretos ni códigos
    await delivery.deliver({ ...sampleMessage, to: 'segundo@example.invalid' });
    expect(deliveredFallback).toHaveLength(1);
    expect(reasons.join(' ')).not.toContain(sampleMessage.code);
    expect(reasons.join(' ')).not.toContain('secret-fake-key');

    // 3) Cuota diaria agotada (límite = 2) -> ni siquiera llama a SES, cae directo a simulado
    await delivery.deliver({ ...sampleMessage, to: 'tercero@example.invalid' });
    expect(transport).toHaveBeenCalledTimes(2);
    expect(deliveredFallback).toHaveLength(2);
    expect(reasons).toEqual(['HTTP_429', 'QuotaDenied']);
  });

  it('registra TransportError sin repetir detalles privados del fallo de red', async () => {
    const reasons: string[] = [];
    const fallback = { deliver: vi.fn(async () => undefined) };
    const transport = vi.fn().mockRejectedValue(new Error(`falló ${sampleMessage.to} ${sampleMessage.code}`));
    const cfg = loadExternalServicesConfig({
      FARMAFIND_MAIL_PROVIDER: 'ses', AWS_REGION: 'us-east-2',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001',
      AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.example',
    });
    const delivery = selectEmailDelivery(cfg.mail, new InMemoryDailyQuotaStore(), fallback,
      transport as unknown as typeof fetch, reason => reasons.push(reason));

    await delivery.deliver(sampleMessage);
    expect(fallback.deliver).toHaveBeenCalledOnce();
    expect(reasons).toEqual(['TransportError']);
    expect(reasons.join(' ')).not.toContain(sampleMessage.to);
    expect(reasons.join(' ')).not.toContain(sampleMessage.code);
  });

  it('si Redis falla, fail-closed degrada a simulado con 0 llamadas a SES', async () => {
    const deliveredFallback: AccountMessage[] = [];
    const fallback: AccountMessageDelivery = { deliver: async m => { deliveredFallback.push(m); } };
    const transport = vi.fn();
    const cfg = loadExternalServicesConfig({
      FARMAFIND_MAIL_PROVIDER: 'ses',
      AWS_REGION: 'us-east-1',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001',
      AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.example',
    });
    const delivery = selectEmailDelivery(cfg.mail, new RedisDailyQuotaStore(null), fallback, transport as unknown as typeof fetch);

    await delivery.deliver(sampleMessage);
    expect(transport).not.toHaveBeenCalled();
    expect(deliveredFallback).toHaveLength(1);
  });
});
