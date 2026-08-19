import { Router } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';

const router = Router();

async function getOrCreateSettings() {
  return prisma.shopSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1 },
  });
}

// Deliberately before authenticate(): the sign-in screen has to show the
// shop's name to someone who isn't signed in yet. Only the name is exposed
// here — never the phone number or anything else on the record.
router.get('/public', async (_req, res) => {
  const settings = await getOrCreateSettings();
  res.json({ name: settings.name });
});

router.use(authenticate);

// Any signed-in user can read this — a cashier printing a receipt needs the
// shop name and phone number too, not just the owner.
router.get('/', async (_req, res) => {
  const settings = await getOrCreateSettings();
  // Counted so the Settings page can say exactly what switching the fabric
  // module off would hide, instead of warning about it in the abstract.
  const fabricProductCount = await prisma.part.count({ where: { active: true, fabric: { isNot: null } } });
  res.json({ ...settings, fabricProductCount });
});

const updateSchema = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  fabricEnabled: z.boolean().optional(),
  negotiationEnabled: z.boolean().optional(),
  // Capped at 90: a limit that allows almost the whole price off is not a
  // limit, and 100 would let anything be given away free.
  maxNegotiationPercent: z.number().min(0).max(90).optional(),
});

router.patch('/', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const before = await getOrCreateSettings();
  const settings = await prisma.shopSettings.update({
    where: { id: 1 },
    data: {
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      // Switching the module off never deletes anything: the fabric products,
      // their bundles and their history all stay exactly where they are, and
      // simply stop appearing until it is switched back on.
      ...(parsed.data.fabricEnabled === undefined ? {} : { fabricEnabled: parsed.data.fabricEnabled }),
      ...(parsed.data.negotiationEnabled === undefined
        ? {}
        : { negotiationEnabled: parsed.data.negotiationEnabled }),
      ...(parsed.data.maxNegotiationPercent === undefined
        ? {}
        : { maxNegotiationPercent: parsed.data.maxNegotiationPercent }),
    },
  });

  await writeAudit({ user: req.user!, action: 'SETTINGS_UPDATE', entityType: 'System', before, after: settings });
  res.json(settings);
});

export default router;
