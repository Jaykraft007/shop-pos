import { Router } from 'express';
import { Role } from '@prisma/client';
import { authenticate, requireRole } from '../middleware/auth';
import { runBackup, listBackups, BACKUP_DIR, PG_RESTORE_PATH, getConnectionInfo } from '../backup';
import { writeAudit } from '../utils/audit';

const router = Router();
router.use(authenticate, requireRole(Role.ADMIN));

router.get('/', (_req, res) => {
  res.json({
    directory: BACKUP_DIR,
    pgRestorePath: PG_RESTORE_PATH,
    database: getConnectionInfo(),
    files: listBackups(),
  });
});

router.post('/run', async (req, res) => {
  try {
    const file = await runBackup();
    await writeAudit({ userId: req.user!.id, action: 'BACKUP_RUN', entityType: 'System', after: { file } });
    res.json({ ok: true, file });
  } catch (err: any) {
    res.status(500).json({ error: err.message ?? 'Backup failed' });
  }
});

export default router;
