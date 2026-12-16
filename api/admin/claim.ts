import type { Request, Response } from 'express';
import { handleVercelRequest } from '../../server.ts';

export default function handler(req: Request, res: Response): Promise<void> {
  return handleVercelRequest(req, res);
}
