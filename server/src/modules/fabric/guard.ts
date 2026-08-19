import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../prisma';

/**
 * The module switch. A shop that doesn't sell cloth never turns this on and
 * never meets any of the code behind it.
 */
export async function isFabricEnabled(): Promise<boolean> {
  const settings = await prisma.shopSettings.findUnique({
    where: { id: 1 },
    select: { fabricEnabled: true },
  });
  return settings?.fabricEnabled ?? false;
}

/**
 * Guards every /api/fabric route. With the module off they report 404 rather
 * than 403 — as far as a caller is concerned the feature isn't there, which
 * is also what the browser sees if a stale tab is left open after an owner
 * switches the module off.
 */
export async function requireFabricModule(_req: Request, res: Response, next: NextFunction) {
  if (!(await isFabricEnabled())) {
    return res.status(404).json({ error: 'The fabric module is not turned on for this shop.' });
  }
  next();
}
