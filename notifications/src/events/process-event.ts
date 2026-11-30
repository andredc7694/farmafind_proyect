import type { NotificationEvent } from './contract.js';
import type { Acceptance, EventRepository } from './repository.js';

/** Puerto opcional para despacho externo (SES sandbox con respaldo local). Apagado = solo persistencia F05. */
export interface NotificationDispatchPort {
  notifyAccepted(event: NotificationEvent): Promise<void>;
}

export class ProcessEvent {
  constructor(
    private readonly repository: EventRepository,
    private readonly clock: { now(): Date },
    private readonly dispatch?: NotificationDispatchPort
  ) {}

  async execute(event: NotificationEvent, hash: string): Promise<Acceptance> {
    const result = await this.repository.accept(event, hash, this.clock.now());
    if (result === 'accepted' && this.dispatch) {
      await this.dispatch.notifyAccepted(event).catch(() => undefined);
    }
    return result;
  }
}
