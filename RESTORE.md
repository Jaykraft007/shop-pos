# Restoring the shop's data from a backup

Read this if something has gone wrong — data looks lost, wrong, or corrupted
— and you need to bring the database back from a backup file. It's written
so someone with **no prior experience** can follow it exactly and succeed,
even if the person who set this system up isn't around to help.

Take your time. There's no step here you can't undo by trying again, except
step 5 — read the warning there before you run anything.

---

## Before you start

You'll need:

- **A backup file.** These live in this folder on this computer:

  ```
  C:\Users\user\Documents\shop-pos\backups
  ```

  Open that folder in File Explorer. Each file is named like
  `shop_pos_2026-08-08T02-44-48-315Z.dump` — the numbers after `shop_pos_`
  are the date and time it was taken. **Pick the most recent one**, unless
  you specifically know you need an older one (for example, if last night's
  backup already contains the bad data you're trying to undo).

- **A password.** Open the file `server\.env` in this project folder with
  Notepad. Find the line that starts with `DATABASE_URL=`. It looks like:

  ```
  DATABASE_URL="postgresql://postgres:SOMEPASSWORD@127.0.0.1:5432/shop_pos?schema=public"
  ```

  The password is the part between `postgres:` and `@127.0.0.1`. You'll be
  asked to type or paste this in step 5. Keep this file open, or write the
  password down somewhere private for now.

---

## Step 1 — Stop the shop app

If the app is running (the black server window, and/or the app open in a
browser tab), close it. Restoring while it's running risks the app writing
new data in the middle of the restore and corrupting things further.

If it's running as a terminal window, click into that window and press
`Ctrl+C`, or just close the window.

---

## Step 2 — Open a terminal

A terminal is a black window where you type commands instead of clicking.

- Click the **Start** button (Windows logo, bottom-left of the screen)
- Type `cmd`
- Press **Enter**

A black window titled "Command Prompt" opens. This is where you'll type the
commands below.

---

## Step 3 — Copy the backup file's full path

In the File Explorer window from before, **right-click the backup file** you
picked, and choose **Copy as path**. (If you don't see that option,
right-click and choose **Copy**, then use `Ctrl+V` wherever the path is
needed below.)

This copies something like:
```
"C:\Users\user\Documents\shop-pos\backups\shop_pos_2026-08-08T02-44-48-315Z.dump"
```

---

## Step 4 — Build the restore command

In the Command Prompt window, type the following **but don't press Enter
yet**. Everything here except the very last part (the file path) is already
correct for this computer — you don't need to change it:

```
"C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h 127.0.0.1 -p 5432 -U postgres -d shop_pos --clean --if-exists
```

Now click at the end of that line, add one space, and paste the file path
you copied in step 3 (right-click in the Command Prompt window to paste, or
press `Ctrl+V`). The finished line should look like:

```
"C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h 127.0.0.1 -p 5432 -U postgres -d shop_pos --clean --if-exists "C:\Users\user\Documents\shop-pos\backups\shop_pos_2026-08-08T02-44-48-315Z.dump"
```

> Tip: there's also a **Copy** button next to every backup on the app's
> **Backups** page (when the app is running) that builds this exact line
> for you, filename included — you can paste that straight into the
> terminal instead of typing it out.

---

## Step 5 — Run it

⚠️ **Read this first.** This command erases everything currently in the
shop's database and replaces it with what was in the backup. Any sale,
product change, or new customer added *after* that backup was taken will be
gone. If you're not sure this is what you want, stop and get a second
opinion before continuing.

Ready? Press **Enter**.

You'll likely be asked:
```
Password:
```
Type or paste the password from `server\.env` (step "Before you start")
and press **Enter**. Nothing will appear on screen as you type — that's
normal, it's hidden for privacy. Just type it and press Enter.

The command will run for a few seconds and print some lines starting with
things like `pg_restore:`. That's normal — it's narrating what it's doing.
It's done when you're back at a blank `C:\...>` prompt.

---

## Step 6 — What "it worked" looks like

Some lines that mention "does not exist, skipping" are normal — they're
expected the first time you restore. What you're watching for is that the
command finishes and returns you to the prompt **without** a message like:

```
pg_restore: error: ...
```

If you see `error` anywhere in red or in the output, see Troubleshooting
below before continuing.

---

## Step 7 — Start the app again

Start the server and the app the same way you normally do (for example,
`npm run dev` in the `server` folder, and again in the `client` folder — ask
whoever set this up if you're not sure how it's normally started).

Log in and check the **Dashboard** and **Sales** pages — the numbers there
should now match what was in the backup you restored.

---

## Troubleshooting

**`'pg_restore.exe' is not recognized...` or "The system cannot find the file specified"**
The PostgreSQL install may be in a different folder or a different version
number than 18. Open `C:\Program Files\PostgreSQL\` in File Explorer, see
what version folder is actually there (e.g. `16`, `17`), and use that
number in the command instead of `18`.

**`password authentication failed for user "postgres"`**
The password wasn't typed correctly, or `server\.env` has since changed.
Re-open `server\.env` and re-check the password between `postgres:` and
`@127.0.0.1` carefully — it's case-sensitive and may include symbols.

**`database "shop_pos" does not exist`**
This means there's no database to restore *into* yet — this only happens on
a brand new computer that's never run the app. Run this first, then repeat
step 5:
```
"C:\Program Files\PostgreSQL\18\bin\createdb.exe" -h 127.0.0.1 -p 5432 -U postgres shop_pos
```

**Nothing seems to have changed after restoring**
Make sure you fully closed and restarted the app (step 7) — it may have
been showing you cached data from before the restore. A full refresh of the
browser page after restarting the server usually fixes this too.

**You're stuck on something not listed here**
Don't guess further — copy the exact error text somewhere safe and get help
from someone with PostgreSQL experience before trying more commands. It's
much easier to fix from a stopped state than from a half-finished command.

---

## For reference — where things live on this computer

| What | Where |
|---|---|
| Backup files | `C:\Users\user\Documents\shop-pos\backups` |
| Database password | `server\.env`, in the `DATABASE_URL` line |
| Restore tool | `C:\Program Files\PostgreSQL\18\bin\pg_restore.exe` |
| Database name | `shop_pos` |
| Database host / port | `127.0.0.1` / `5432` |

This same information, plus a ready-made restore command per backup file, is
also shown on the app's **Backups** page (Manage → Backups) whenever the app
is running — this file exists so it's available even when it isn't.
