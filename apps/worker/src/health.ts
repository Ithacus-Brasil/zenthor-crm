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

  constructor(private readonly options: WorkerHealthServerOptions) {}

  async start(): Promise<void> {
    if (this.server) return;

    this.server = createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/health') {
        response.writeHead(404).end();
        return;
      }

      void this.respond(response);
    });

    await new Promise<void>((resolve, reject) => {
      const server = this.server;
      if (!server) {
        reject(new Error('Health server was not created'));
        return;
      }

      const onError = (error: Error) => {
        server.removeListener('listening', onListening);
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
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return;

    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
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
