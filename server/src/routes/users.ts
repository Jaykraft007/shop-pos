import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';

const router = Router();
router.use(authenticate, requireRole(Role.ADMIN));

router.get('/', async (_req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, username: true, role: true, active: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  res.json(users);
});

const createSchema = z.object({
  name: z.string().min(1),
  username: z.string().min(3),
  password: z.string().min(6),
  role: z.nativeEnum(Role),
});

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { name, username, password, role } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) return res.status(409).json({ error: 'Username already taken' });

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { name, username, passwordHash, role },
    select: { id: true, name: true, username: true, role: true, active: true, createdAt: true },
  });

  await writeAudit({ user: req.user!, action: 'USER_CREATE', entityType: 'User', entityId: user.id, after: user });
  res.status(201).json(user);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  role: z.nativeEnum(Role).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6).optional(),
});

router.patch('/:id', async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const before = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!before) return res.status(404).json({ error: 'User not found' });

  const { password, ...rest } = parsed.data;
  const data: any = { ...rest };
  if (password) data.passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.update({
    where: { id: req.params.id },
    data,
    select: { id: true, name: true, username: true, role: true, active: true, createdAt: true },
  });

  await writeAudit({
    user: req.user!,
    action: 'USER_UPDATE',
    entityType: 'User',
    entityId: user.id,
    before: { name: before.name, role: before.role, active: before.active },
    after: user,
  });
  res.json(user);
});

// DELETE /api/users/:id — a real delete, not a deactivation. The staff row
// goes; their sales, stock movements and audit entries stay, still showing
// their name from the snapshot columns written when those records were made.
router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return res.status(404).json({ error: 'Staff member not found' });

  // Both of these would lock the owner out of their own till.
  if (id === req.user!.id) {
    return res.status(400).json({ error: 'You cannot delete the account you are signed in with' });
  }
  if (user.role === Role.ADMIN) {
    const adminCount = await prisma.user.count({ where: { role: Role.ADMIN } });
    if (adminCount <= 1) {
      return res.status(400).json({ error: 'This is the only owner account — deleting it would lock everyone out' });
    }
  }

  // Audited before the row is gone, so the log records who was removed.
  await writeAudit({
    user: req.user!,
    action: 'USER_DELETE',
    entityType: 'User',
    entityId: user.id,
    before: { name: user.name, username: user.username, role: user.role, active: user.active },
  });

  await prisma.user.delete({ where: { id } });
  res.json({ ok: true });
});

export default router;
