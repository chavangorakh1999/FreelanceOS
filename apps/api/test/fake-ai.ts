import { createServer, IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Seen { path: string; headers: IncomingMessage['headers']; body: Buffer }
export interface FakeAi {
  url: string;
  seen: Seen[];
  /** Next speech-to-text answer: a status and JSON body. */
  stt: { status: number; body: unknown; /** Answer 400 to requests whose form matches, as the API does for an option it does not take. */ refuse?: RegExp };
  /** Next Claude answer, by kind (picked from the system prompt). */
  claude: { requirements: unknown; breakdown: unknown; stopReason?: string; status?: number };
  close: () => Promise<void>;
}

/** Stands in for ElevenLabs Scribe and the Anthropic Messages API, recording every request. */
export async function fakeAi(): Promise<FakeAi> {
  const f = {
    seen: [] as Seen[],
    stt: { status: 200, body: {} as unknown, refuse: undefined as RegExp | undefined },
    claude: { requirements: {} as unknown, breakdown: {} as unknown, stopReason: 'end_turn' as string | undefined, status: 200 as number | undefined },
  };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      f.seen.push({ path: req.url ?? '', headers: req.headers, body });
      const send = (status: number, json: unknown) => { res.writeHead(status, { 'content-type': 'application/json', 'request-id': 'req_fake' }); res.end(JSON.stringify(json)); };
      if (req.url?.startsWith('/v1/speech-to-text')) return f.stt.refuse?.test(body.toString('latin1')) ? send(400, { detail: { status: 'invalid_parameters', message: 'Unsupported combination' } }) : send(f.stt.status, f.stt.body);
      if (req.url?.startsWith('/v1/messages')) {
        if (f.claude.status && f.claude.status !== 200) return send(f.claude.status, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
        const p = JSON.parse(body.toString()) as { model: string; system: string | { text: string }[] };
        const kind = (typeof p.system === 'string' ? p.system : p.system[0]!.text).includes('pricing calculator') ? 'breakdown' : 'requirements';
        return send(200, {
          id: 'msg_fake', type: 'message', role: 'assistant', model: p.model, stop_reason: f.claude.stopReason ?? 'end_turn', stop_sequence: null,
          content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: JSON.stringify(f.claude[kind]) }],
          usage: { input_tokens: 1200, output_tokens: 800, cache_read_input_tokens: 300, cache_creation_input_tokens: 0 },
        });
      }
      send(404, { error: 'unknown path' });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return Object.assign(f, { url, close: () => new Promise<void>((r) => server.close(() => r())) });
}
