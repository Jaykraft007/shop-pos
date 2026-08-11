import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const { search } = req.query as Record<string, string | undefined>;
  const where = search
    ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { phone: { contains: search } }] }
    : {};
  const customers = await prisma.customer.findMany({ where, orderBy: { name: 'asc' }, take: 50 });
  res.json(customers);
});

const createSchema = z.object({ name: z.string().min(1), phone: z.string().optional() });

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const customer = await prisma.customer.create({ data: parsed.data });
  res.status(201).json(customer);
});

export default router;
