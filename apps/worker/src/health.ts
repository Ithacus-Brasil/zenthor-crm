import { createServer, type Server, type ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { ConnectionState } from './channel/types.js';

export type WorkerHealthState = {
  hasLock: boolean;
  lastBeatAt: Date | null;
  channelStatus: ConnectionState | null;
};

export type WorkerHealthServerOptions = {
  pool: Pool;
  workerId: string;
  port: number;
  heartbeatIntervalMs: number;
  state: () => WorkerHealthState;
};

export class WorkerHealthServer {
  private server: Server | null = null;
  private startPromise: Promise<void> | null = null;
  private stopPromise: Promise<void> | null = null;
  private stopped = false;

  constructor(private readonly options: WorkerHealthServerOptions) {}

  async start(): Promise<void> {
    if (this.stopped) return;
    if (this.startPromise) return this.startPromise;

    const server = createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/health') {
        response.writeHead(404).end();
        return;
      }

      void this.respond(response);
    });
    this.server = server;

    this.startPromise = new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.removeListener('listening', onListening);
        if (this.server === server) this.server = null;
        this.startPromise = null;
        reject(error);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve();
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(this.options.port, '0.0.0.0');
    });

    return this.startPromise;
  }

  async stop(): Promise<void> {
    if (this.stopPromise) return this.stopPromise;

    this.stopped = true;
    const server = this.server;
    if (!server) return;

    this.stopPromise = (async () => {
      try {
        await this.startPromise;
      } catch {
        return;
      }

      if (!server.listening) return;

      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });

      if (this.server === server) this.server = null;
    })();

    return this.stopPromise;
  }

  private async respond(response: ServerResponse): Promise<void> {
    const state = this.options.state();
    let databaseReachable = false;

    try {
      await this.options.pool.query('select 1');
      databaseReachable = true;
    } catch {
      databaseReachable = false;
    }

    const beatAgeMs = state.lastBeatAt
      ? Date.now() - state.lastBeatAt.getTime()
      : Number.POSITIVE_INFINITY;
    const healthy =
      databaseReachable &&
      beatAgeMs >= 0 &&
      beatAgeMs < this.options.heartbeatIntervalMs * 2;
    const body = JSON.stringify({
      status: healthy ? 'ok' : 'unhealthy',
      workerId: this.options.workerId,
      hasLock: state.hasLock,
      lastBeatAt: state.lastBeatAt?.toISOString() ?? null,
      channelStatus: state.channelStatus,
    });

    response.writeHead(healthy ? 200 : 503, {
      'Content-Type': 'application/json; charset=utf-8',
    });
    response.end(body);
  }
}
