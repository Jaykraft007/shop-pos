# Upgrading a shop that's already running an older version

Read this if a shop is **already using this app** with real sales in it, and
you want to move them to a newer version without losing anything.

Your existing data stays exactly where it is. The upgrade does not touch your
sales, products, staff or customers — it only adds the new things the new
version needs.

Take your time. Step 1 is the one that makes everything else safe to try.

---

## Step 1 — Take a backup first. Don't skip this.

This is the only step that can't be done afterwards.

If the app is currently running, open it, go to **Manage → Backups**, and
click **Back up now**. Wait for the new file to appear in the list.

If the app won't start, take the backup from a terminal instead:

```
cd C:\Users\user\Documents\shop-pos
npm run backup --prefix server
```

Either way, open the `backups` folder and confirm there's a file with
today's date in it. If anything goes wrong later, [RESTORE.md](RESTORE.md)
puts the shop back exactly as it is right now.

---

## Step 2 — Stop the app

Close the black server window (click into it and press `Ctrl+C`, or just
close it). Also close the browser tab.

Upgrading while it's running will fail — the running app holds files that
need replacing.

---

## Step 3 — Put the new version in place

Download or copy the new version over the shop's existing folder.

**Two things must survive this step:**

| Keep | Why |
|---|---|
| `server\.env` | Holds the database password and sign-in secret. **This file is not included in the download** — the shop's existing one must stay. Without it the app cannot find its own database. |
| `backups\` | The shop's safety net. |

**What about the `node_modules` folders?**

You can leave them. There are three (main folder, `server`, `client`) and
they hold downloaded code, not the shop's data. The app rebuilds the part
that matters — the database client — automatically on every start, so a
leftover old one can't leave you running a mismatched version.

Deleting all three is still the cleanest option if you have the time and a
decent connection, since step 4 then rebuilds them from scratch.

If you're unsure whether `server\.env` survived: open the `server` folder
and check the file is there. If it's missing, copy it back from the backup
of the old folder before continuing. Don't guess at recreating it — the
password has to match the database exactly.

---

## Step 4 — Install and start

Just start the app the way the shop normally does — **double-click
`Start Shop POS.bat`**.

That's it. On startup it applies any database updates and rebuilds its
database client to match, then launches. If anything fails it stops and
says so instead of starting in a half-updated state. You don't need to run
any database commands by hand.

**If it reports a missing package** (for example `'concurrently' is not
recognized`), the new version needs a library the old one didn't have.
Open a terminal in the shop's folder (Start → type `cmd` → Enter, then `cd`
to the folder) and run:

```
npm run setup
```

That takes a few minutes and prints a lot of text — warnings saying `npm
warn deprecated` are normal. Then double-click the bat file again.

---

## Step 5 — Check it worked

Sign in and confirm:

- The **Dashboard** shows the shop's real figures, not zeros
- **Sales** still lists past receipts, with the right staff names on them
- **Products** still shows the shop's stock

If all three look right, the upgrade is done.

---

## What actually changed in the database

For reassurance, when moving to the customer-credit version:

- **Nothing is deleted or overwritten.** Only new columns are added.
- **Every past sale is treated as paid in full**, which is what it was —
  so no customer suddenly appears to owe money.
- **Past sales keep the staff name on them**, stored as text. That's what
  lets a staff account be deleted later without damaging old records.
- The change is **not reversible** without the backup from step 1. That's
  what step 1 is for.

When moving to the fabric version:

- **Quantities can now hold halves and quarters**, so cloth can be sold by
  the yard. Existing quantities are unchanged — a product holding 28 still
  holds exactly 28, and every past sale keeps the exact quantity it was rung
  up with. Nothing is recalculated.
- **The fabric module is off.** Three new tables are added and left empty.
  Until an owner switches the module on in Settings, the app looks and behaves
  exactly as it did before — same screens, same buttons, same receipts.
- **Every existing product is marked as sold in whole units**, which is what
  it has always been. Nothing becomes sellable in halves by accident.
- As above, the change is **not reversible** without the backup from step 1.

If the shop does not sell cloth, there is nothing to do after upgrading. If it
does, see **Selling Fabric** in [README.md](README.md).

When moving to the version that lets staff agree prices:

- **Every past sale is treated as having been sold at its asking price**,
  which is what happened — so no old receipt starts claiming a discount that
  was never given, and no past figure changes.
- **Agreeing prices is off.** Until an owner turns it on in Settings, the till
  behaves exactly as it did before.
- Discounts off the whole bill work as they always have and are untouched.

When moving to the version with tailor prices:

- **No product has a tailor price and no customer is a tailor**, so every
  price stays exactly as it was until you set one.
- **Every past sale is marked as sold at ordinary prices**, which is what
  happened.
- Only an owner can mark a customer as a tailor. If a cashier's screen sends
  that flag, it is ignored rather than refused, so nothing at the till breaks.

---

## Troubleshooting

**`'concurrently' is not recognized as an internal or external command`**
The main folder's dependencies weren't installed. Run `npm install` on its
own (no `--prefix`) in the shop's main folder, then start the app again.
Older versions of `npm run setup` skipped this — the current one doesn't.

**`'prisma' is not recognized...`**
`npm run setup` didn't finish. Scroll up in the terminal to find the real
error — it's usually a network problem (see the next entry). Fix that, run
`npm run setup` again, and check it completes without errors this time.

**`getaddrinfo ENOENT registry.npmjs.org`, or `tarball ... seems to be corrupted`**
The computer couldn't reach the internet to download the code libraries.
This is a network problem, not an app problem. Check the connection, then:

```
npm cache clean --force
npm run setup
```

**A prompt saying `Need to install the following packages: prisma@7...`**
Something is running `npx prisma` directly. Don't accept it — that fetches
the wrong version. Press `Ctrl+C` and use `npm run migrate` from the shop's
main folder instead, which uses the correct version already installed.

**`Can't reach database server at 127.0.0.1:5432`**
PostgreSQL isn't running. Start it from Windows Services (Start → type
`services.msc` → find the `postgresql` entry → Start), then try again.

**`Environment variable not found: DATABASE_URL`**
`server\.env` is missing — see step 3. Restore it from the old folder.

**Anything else**
Stop. The shop's data is still safe in the backup from step 1. Copy the
exact error text somewhere and get help rather than trying more commands.
