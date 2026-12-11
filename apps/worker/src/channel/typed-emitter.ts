import { EventEmitter } from 'node:events';

export class TypedEmitter<Events extends object> {
  private readonly emitter = new EventEmitter();

  on<K extends keyof Events>(
    event: K,
    callback: (payload: Events[K]) => void,
  ) {
    this.emitter.on(event as string, callback);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]) {
    return this.emitter.emit(event as string, payload);
  }
}
