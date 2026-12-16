import type { ServerResponse } from 'node:http';
import { handleBootstrapStatus, type VercelApiRequest } from '../../src/server/vercelApi.ts';

export default function handler(req: VercelApiRequest, res: ServerResponse): Promise<void> {
  return handleBootstrapStatus(req, res);
}
