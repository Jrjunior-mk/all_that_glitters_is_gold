import { EventEmitter } from "node:events";

export interface RealtimeEvent {
  type:
    | "COLLECTION_CREATED"
    | "COLLECTION_VERIFIED"
    | "REQUEST_CREATED"
    | "REQUEST_UPDATED"
    | "INVENTORY_UPDATED"
    | "BATCH_UPDATED"
    | "PRODUCT_UPDATED"
    | "SALE_CREATED"
    | "FINANCE_UPDATED"
    | "EVENT_UPDATED"
    | "NOTIFICATION_CREATED"
    | "SETTINGS_UPDATED"
    | "IOT_READING";
  message: string;
  timestamp: string;
  payload?: Record<string, unknown>;
}

const globalForRealtime = globalThis as unknown as {
  __twendeEmitter?: EventEmitter;
};

const emitter = globalForRealtime.__twendeEmitter ?? new EventEmitter();
emitter.setMaxListeners(100);
if (!globalForRealtime.__twendeEmitter) {
  globalForRealtime.__twendeEmitter = emitter;
}

export function emitRealtimeEvent(event: Omit<RealtimeEvent, "timestamp">) {
  emitter.emit("twende:event", {
    ...event,
    timestamp: new Date().toISOString(),
  } satisfies RealtimeEvent);
}

export function subscribeRealtime(listener: (event: RealtimeEvent) => void): () => void {
  emitter.on("twende:event", listener);
  return () => {
    emitter.off("twende:event", listener);
  };
}
