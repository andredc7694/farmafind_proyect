// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { HISTORY_KEY, syncChatOwner, writeChatHistory } from '../../src/assistant/chat-history.js';

const talk = () => writeChatHistory([{ question: 'pregunta ficticia', respuesta: 'respuesta' }], {});
const stored = () => window.sessionStorage.getItem(HISTORY_KEY);
afterEach(() => window.sessionStorage.clear());

describe('historial de FarmaIA y sesión', () => {
  it('lo escrito sin sesión se conserva al iniciarla y con la misma cuenta', () => {
    syncChatOwner(undefined); talk(); syncChatOwner('u-1'); syncChatOwner('u-1');
    expect(stored()).toContain('pregunta ficticia');
  });
  it('se borra cuando la sesión caduca', () => {
    syncChatOwner('u-1'); talk(); syncChatOwner(undefined);
    expect(stored()).toBeNull();
  });
  it('se borra cuando cambia el usuario', () => {
    syncChatOwner('u-1'); talk(); syncChatOwner('u-2');
    expect(stored()).toBeNull();
  });
});
