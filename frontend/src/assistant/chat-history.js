/**
 * Conversación de FarmaIA guardada solo en la pestaña (sessionStorage, nunca localStorage).
 * Se borra al cerrar el chat o la sesión; minimizar la conserva.
 */
export const HISTORY_KEY = 'farmafind.chat.history';
export const CHAT_CLEARED_EVENT = 'farmafind:chat-cleared';
const MAX_ANSWERS = 30;

const empty = () => ({ answers: [], context: {} });
const valid = item => item && typeof item.question === 'string' && typeof item.respuesta === 'string';

export function readChatHistory() {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(HISTORY_KEY));
    if (!Array.isArray(value?.answers) || !value.answers.every(valid)) return empty();
    return { answers: value.answers, context: value.context && typeof value.context === 'object' ? value.context : {} };
  } catch { return empty(); }
}

export function writeChatHistory(answers, context) {
  try {
    if (answers.length === 0) window.sessionStorage.removeItem(HISTORY_KEY);
    else window.sessionStorage.setItem(HISTORY_KEY, JSON.stringify({ answers: answers.slice(-MAX_ANSWERS), context }));
  } catch { /* sin almacenamiento: la conversación vive solo en memoria */ }
}

export function clearChatHistory() {
  try { window.sessionStorage.removeItem(HISTORY_KEY); } catch { /* sin almacenamiento */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHAT_CLEARED_EVENT));
}
