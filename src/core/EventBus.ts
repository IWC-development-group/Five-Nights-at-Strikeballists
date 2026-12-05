/** Типизированная шина событий (core → visuals/gui). Без зависимостей. */

type Handler<T> = (payload: T) => void;

export class EventBus<M extends object> {
  private readonly listeners = new Map<keyof M, Set<Handler<unknown>>>();

  on<K extends keyof M>(event: K, handler: Handler<M[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as Handler<unknown>);
    return () => this.off(event, handler);
  }

  off<K extends keyof M>(event: K, handler: Handler<M[K]>): void {
    this.listeners.get(event)?.delete(handler as Handler<unknown>);
  }

  emit<K extends keyof M>(event: K, payload: M[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    // Копия — чтобы подписчик мог отписаться во время обработки.
    for (const handler of [...set]) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`[EventBus] Ошибка в обработчике «${String(event)}»`, error);
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
