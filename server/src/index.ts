import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import partRoutes from './routes/parts';
import saleRoutes from './routes/sales';
import auditRoutes from './routes/audit';
import customerRoutes from './routes/customers';
import dashboardRoutes from './routes/dashboard';
import backupRoutes from './routes/backups';
import settingsRoutes from './routes/settings';
import fabricRoutes from './modules/fabric/routes';
import { startBackupScheduler } from './backupScheduler';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/parts', partRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/backups', backupRoutes);
app.use('/api/settings', settingsRoutes);
// Optional module. Every route behind here reports 404 until a shop owner
// turns fabric selling on in Settings.
app.use('/api/fabric', fabricRoutes);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const port = process.env.PORT ? Number(process.env.PORT) : 4000;
app.listen(port, () => {
  console.log(`Shop POS API listening on http://localhost:${port}`);
  startBackupScheduler();
});
