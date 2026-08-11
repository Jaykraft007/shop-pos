import { Router } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';

const router = Router();
router.use(authenticate);

async function getOrCreateSettings() {
  return prisma.shopSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1 },
  });
}

// Any signed-in user can read this — a cashier printing a receipt needs the
// shop name and phone number too, not just the owner.
router.get('/', async (_req, res) => {
  res.json(await getOrCreateSettings());
});

const updateSchema = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
});

router.patch('/', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const before = await getOrCreateSettings();
  const settings = await prisma.shopSettings.update({
    where: { id: 1 },
    data: { name: parsed.data.name, phone: parsed.data.phone || null },
  });

  await writeAudit({ userId: req.user!.id, action: 'SETTINGS_UPDATE', entityType: 'System', before, after: settings });
  res.json(settings);
});

export default router;
