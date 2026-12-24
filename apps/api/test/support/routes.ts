import type { INestApplication } from '@nestjs/common';
import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Every route Express knows, as `GET /path/:id`. */
export function registeredRoutes(app: INestApplication): string[] {
  const instance = app.getHttpAdapter().getInstance() as {
    router?: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
    _router?: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
  };
  const stack = (instance.router ?? instance._router)!.stack;
  const out: string[] = [];
  for (const layer of stack) {
    if (!layer.route) continue;
    for (const m of Object.keys(layer.route.methods)) {
      out.push(`${m.toUpperCase()} ${layer.route.path}`);
    }
  }
  return out;
}

/** Opens the live updates, waits for `wanted` lines at most a moment, and hangs up. */
export async function openStream(
  app: INestApplication,
  token: string,
  meanwhile?: () => Promise<unknown>,
): Promise<{ status: number; text: string }> {
  const server = app.getHttpServer() as Server;
  if (!server.listening) await new Promise<void>((ok) => server.listen(0, ok));
  const { port } = server.address() as AddressInfo;
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        port,
        path: '/admin/people/stream',
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      },
      (res) => {
        let text = '';
        const done = () => {
          req.destroy();
          resolve({ status: res.statusCode!, text });
        };
        res.on('data', (d: Buffer) => {
          text += d.toString();
          if (!meanwhile || text.includes('data: changed')) done();
        });
        res.on('end', done);
        res.on('error', () => undefined);
        if (meanwhile) {
          setTimeout(() => void meanwhile().catch(reject), 300);
          setTimeout(done, 4000);
        }
      },
    );
    req.on('error', reject);
  });
}
