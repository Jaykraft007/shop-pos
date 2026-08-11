# Shop POS

A browser-based point-of-sale and inventory application for a single shop.
It includes sales checkout, stock management, customers, users, audit logs,
daily database backups, and receipt printing.

## What You Need

Install these before running the project on a new computer:

- [Node.js](https://nodejs.org/) 20 LTS or newer (includes npm)
- [PostgreSQL](https://www.postgresql.org/download/windows/) 16, 17, or 18
- Git, if you are cloning this repository from GitHub

The application is designed to run on Windows. PostgreSQL must be running on
the same computer as the app. During PostgreSQL installation, remember the
password chosen for the `postgres` database user.

For automatic backups, install PostgreSQL with its command-line tools. The
app defaults to the PostgreSQL 18 `pg_dump.exe` location, but this can be
changed in `server/.env` for another version or installation folder.

## Clean Setup

1. Clone the repository and open its folder in PowerShell:

   ```powershell
   git clone https://github.com/YOUR-ACCOUNT/YOUR-REPOSITORY.git shop-pos
   cd shop-pos
   ```

2. Create an empty PostgreSQL database named `shop_pos`. In **SQL Shell
   (psql)**, run:

   ```sql
   CREATE DATABASE shop_pos;
   ```

3. Create the server environment file from the supplied template:

   ```powershell
   Copy-Item server/.env.example server/.env
   ```

4. Edit `server/.env` and set `DATABASE_URL` to the password used when you
   installed PostgreSQL. Set `JWT_SECRET` to a long, random value. Do not
   commit this file. If the database password contains special URL characters
   such as `@`, `:`, `/`, or `#`, URL-encode it first.

5. Install dependencies, generate Prisma's database client, apply the tracked
   database migrations, and create the first administrator:

   ```powershell
   npm run setup
   npm run prisma:generate --prefix server
   npx prisma migrate deploy --schema server/prisma/schema.prisma
   npm run seed --prefix server
   ```

6. Start the application:

   ```powershell
   npm run dev
   ```

   The API starts on `http://localhost:4000` and the browser opens the web
   app, normally at `http://localhost:5173`.

7. Sign in with the temporary administrator account:

   ```text
   Username: admin
   Password: admin123
   ```

   Change this password immediately and create separate user accounts for
   staff.

## Daily Use

After first-time setup, run `Start Shop POS.bat` by double-clicking it, or run
`npm run dev` from the project folder. Keep the terminal window open while
the shop is using the system; closing it stops the app.

## Database and Backups

- The database is PostgreSQL; it is not stored in this repository.
- Backups run automatically every day at 02:00 while the server is running.
- The most recent 30 backups are retained in the `backups` folder by default.
- An administrator can create a backup from the app's Backups page.
- Follow [RESTORE.md](RESTORE.md) to recover from a backup. Adjust its
  PostgreSQL executable path if the installed version is not 18.

To make a backup manually from the command line:

```powershell
npm run backup --prefix server
```

## Development Commands

| Command | Purpose |
| --- | --- |
| `npm run setup` | Install client and server dependencies |
| `npm run dev` | Run API and web app together for development |
| `npm run build --prefix server` | Compile the server to `server/dist` |
| `npm run build --prefix client` | Type-check and build the web app |
| `npm run lint --prefix client` | Lint the web app |
| `npm run seed --prefix server` | Create the default admin only if it does not exist |
| `npm run backup --prefix server` | Create a PostgreSQL backup |

## Sharing the Project

Before pushing to GitHub, verify that `server/.env`, `backups/`, and all
`node_modules/` folders remain untracked. They contain machine-specific
credentials, business data, or installed dependencies and are intentionally
excluded by `.gitignore`.

Share the repository and this README, not a live database dump, unless the
recipient is explicitly authorized to receive the shop's data. Each new user
should complete **Clean Setup** with their own PostgreSQL password and
`JWT_SECRET`.

## Production Note

`npm run dev` and `Start Shop POS.bat` are intended for local use. For a
permanent shared or internet-accessible installation, use a process manager,
serve the built client through a web server, secure PostgreSQL, configure
HTTPS, and set restrictive CORS rules before exposing it outside the local
network.