import cron from 'node-cron';
import { runBackup } from './backup';

// Runs every day at 02:00 local time. Change the cron expression to '0 2 * * 0'
// for weekly-only if daily is unnecessary for your volume.
export function startBackupScheduler() {
  cron.schedule('0 2 * * *', async () => {
    try {
      const file = await runBackup();
      console.log(`[backup] scheduled backup completed: ${file}`);
    } catch (err) {
      console.error('[backup] scheduled backup failed:', err);
    }
  });
  console.log('[backup] daily backup scheduled for 02:00');
}
