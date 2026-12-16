import type { ServerResponse } from 'node:http';
import { handlePublicConfig, type VercelApiRequest } from '../src/server/vercelApi.ts';

export default function handler(req: VercelApiRequest, res: ServerResponse): Promise<void> {
  return handlePublicConfig(req, res);
}
