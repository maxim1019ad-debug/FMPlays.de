import type { ServerResponse } from 'node:http';
import { sendJson, type VercelApiRequest } from '../src/server/vercelApi.ts';

export default function handler(req: VercelApiRequest, res: ServerResponse): void {
  sendJson(res, 404, {
    error: `API-Endpunkt ${req.method ?? 'GET'} ${req.url ?? ''} nicht gefunden.`,
    code: 'API_ROUTE_NOT_FOUND',
  });
}
