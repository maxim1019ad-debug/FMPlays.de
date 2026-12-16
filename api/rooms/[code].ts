import type { ServerResponse } from 'node:http';
import { handleRoomGet, type VercelApiRequest } from '../../src/server/vercelApi.ts';

export default function handler(req: VercelApiRequest, res: ServerResponse): Promise<void> {
  return handleRoomGet(req, res);
}
