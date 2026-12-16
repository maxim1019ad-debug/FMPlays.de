import type { ServerResponse } from 'node:http';
import { handleAiAutopilot, type VercelApiRequest } from '../src/server/vercelApi.ts';

export { analyzeDiagnostics, interpretAdminCommand } from '../src/server/aiAutopilot.ts';

export default function handler(req: VercelApiRequest, res: ServerResponse): Promise<void> {
  return handleAiAutopilot(req, res);
}
