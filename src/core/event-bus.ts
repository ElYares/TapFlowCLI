import { EventEmitter } from "node:events";

/**
 * Catalogo de eventos del runner observable (ver docs/01-arquitectura.md).
 * Un mismo stream alimenta dashboard, reporters y logs: el contrato del bus
 * es la fuente unica de verdad del estado de una corrida.
 */
export interface TapFlowEventMap {
  "run.start": { runId: string; specPath: string; profile: string; startedAt: string };
  "device.ready": { serial: string; platform: string; name: string };
  "app.launch": { appId: string; activity?: string };
  "step.start": { stepId: string; action: string; args: unknown };
  "step.pass": { stepId: string; durationMs: number };
  "step.fail": { stepId: string; error: string; screenshotPath?: string };
  "screenshot.captured": { stepId?: string; path: string; takenAt: string };
  "log.line": { source: string; level: string; message: string; ts: string };
  "artifact.saved": { kind: string; path: string };
  "run.end": {
    runId: string;
    status: "passed" | "failed";
    totals: { passed: number; failed: number };
    endedAt: string;
  };
}

export type TapFlowEventName = keyof TapFlowEventMap;

/**
 * Emisor central de eventos tipados. Envoltura delgada sobre EventEmitter que
 * fuerza el contrato de {@link TapFlowEventMap}. Agregar un consumidor nuevo
 * (reporter, exporter remoto) es solo suscribirse; no requiere tocar el runner.
 */
export class EventBus {
  private readonly emitter = new EventEmitter();

  emit<E extends TapFlowEventName>(event: E, payload: TapFlowEventMap[E]): void {
    this.emitter.emit(event, payload);
  }

  on<E extends TapFlowEventName>(
    event: E,
    listener: (payload: TapFlowEventMap[E]) => void,
  ): this {
    this.emitter.on(event, listener as (payload: unknown) => void);
    return this;
  }

  off<E extends TapFlowEventName>(
    event: E,
    listener: (payload: TapFlowEventMap[E]) => void,
  ): this {
    this.emitter.off(event, listener as (payload: unknown) => void);
    return this;
  }

  /** Suscribe a todos los eventos del catalogo con un unico listener (util para logs/debug). */
  onAny(listener: (event: TapFlowEventName, payload: unknown) => void): this {
    const names: TapFlowEventName[] = [
      "run.start",
      "device.ready",
      "app.launch",
      "step.start",
      "step.pass",
      "step.fail",
      "screenshot.captured",
      "log.line",
      "artifact.saved",
      "run.end",
    ];
    for (const name of names) {
      this.emitter.on(name, (payload: unknown) => listener(name, payload));
    }
    return this;
  }
}
