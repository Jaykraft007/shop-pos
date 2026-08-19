# Shop POS

A browser-based point-of-sale and inventory application for a single shop.
It includes sales checkout, stock management, customers, users, audit logs,
daily database backups, and receipt printing.

Shops that sell cloth can additionally switch on the **fabric module**, which
adds selling by the yard and bundle tracking. See [Selling Fabric](#selling-fabric).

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

## Selling Fabric

Fabric shops work differently from shops that count things. Cloth arrives in
bundles, each bundle holds a rough number of yards or trousers rather than an
exact one, and a customer buys 1 or 1½ at a time. The fabric module handles
all three, and it is **off by default** — a shop that doesn't sell cloth never
sees it and is unaffected by it.

### Turning it on

Go to **Manage → Settings → Selling fabric** and tick it on. A **Fabric** entry
appears in the sidebar, and the product form gains a fabric section.

### One cloth, many colours

A fabric is set up the way a seller thinks about it: **one cloth, stocked in
several colours**. "Ankara Hollandais 402" is the cloth; Royal Blue, Wine and
Multicolour are its colours.

The cloth holds everything the colours share — the unit, the price, how big a
bundle is, how finely it is cut. Each colour keeps its own bundles and its own
stock, because that is what actually runs out: you can be out of red and still
have plenty of blue.

### Adding a fabric

Go to **Fabric → Add fabric**. Fabrics have their own form; the ordinary
product form is left alone for everything else.

| Setting | What it means |
| --- | --- |
| Fabric name | The cloth, without a colour — e.g. `Ankara Hollandais 402` |
| Sold in | **Yards**, **trousers**, or your own word |
| Price | What **one** yard or trouser sells for |
| Smallest piece you will cut | Whole, half, or quarter |
| Yards per bundle | What the supplier calls a bundle, e.g. 30 |
| Fewest / most | The real range, e.g. 28 to 31 |
| Cost per bundle | Optional — the cost per yard is worked out for you |
| Tell me to reorder at | Unopened bundles left, per colour |
| Colours | Pick a colour and name it — any number of them |

Two things worth getting right:

- **The range.** A "30 yard" bundle is rarely 30 yards. Telling the app the
  truth is what lets it warn you before a roll runs out.
- **The smallest piece is a minimum, not a limit.** Setting it to *half* means
  a customer can buy 1, 1½, 2, 2½, 3 — any amount that lands on a half. It does
  not mean they can only buy halves.

**The colour picker grows with you.** It starts with a set of common colours
and an eyedropper for anything else — any shade at all, named whatever you call
it. Every colour you use then appears under **Yours** the next time, commonest
first, so your usual colours become one tap and stay spelled the same. Nothing
to set up.

**Opening stock is optional and off by default.** If you already have some of a
colour, say how many full bundles plus roughly what is left on the open roll.
The open roll is kept out of bundle averages, since nobody knows how much was
cut off it before today.

### Day to day

- **A delivery arrives.** Fabric → open the cloth → pick the colour →
  **Receive bundles**.
- **Another colour comes in.** Fabric → open the cloth → **Another colour**. It
  inherits the price, bundle size and cut, so it takes seconds.
- **A customer buys.** Checkout → tap the cloth → pick the colour → a keypad
  opens with ½, 1, 1½, 2 as one-tap buttons. Cloth is cut from the oldest open
  bundle first, carrying on into the next if a length spans two.
- **A roll runs out.** Tap **It's finished** on that bundle. Whatever the books
  still claimed is on it is written off and recorded in Activity — the bundle
  simply held less than the label said. Cashiers can do this; they are the ones
  holding the empty roll.
- **Cloth is damaged.** An owner can correct a bundle up or down with a reason,
  recorded the same way.

Over time each finished bundle records what it really held, so the Fabric page
can tell you that your "30 yard" bundles actually average 28.7.

A colour with stock still on it cannot be removed — sell it or write it off
first, so stock never disappears silently.

### Switching it off

Nothing is deleted. The Fabric page disappears and fabric products come off the
till until it is switched back on, at which point everything returns exactly as
it was.

## Agreeing Prices With Customers

For shops where customers haggle. A watch marked ₦30,000 goes for ₦25,000; a
trouser of Jaman wool marked ₦12,500 goes for ₦11,500. Off by default.

Turn it on under **Manage → Settings → Agreeing prices**, and set how far
staff may go down — 10% to start with.

### Why it isn't just a discount

A discount rounds the *bill* down: ₦77,000 to ₦75,000. A negotiation is one
*item* sold for less. Recording the second as the first would lose which
product was cut and by how much, and margin per product becomes guesswork.
So both exist, and they are kept apart.

At the till, tap the price on a cart line and enter the agreed price. The line
shows the old price struck through, and the cart shows what the haggling came
to in total.

### The limits

| Rule | Who it binds |
| --- | --- |
| No lower than your set percentage below the marked price | Staff |
| **Never below what the item cost you** | Staff |
| Never above the marked price | Everyone |
| No limit at all | You, the owner |

The cost floor needs no setting up — the cost price is already on every
product, and selling under it is not a negotiation, it is a loss. A cashier is
never shown the cost price, and the refusal message never reveals it either.

### Seeing it afterwards

- **Every receipt** prints the agreed price next to the one that was asked, so
  the customer leaves holding a record of what was actually rung up.
- **Sales** shows the amount agreed off each sale, and the exact
  "₦11,500 instead of ₦12,500" on the line it came off.
- **A panel above the sales list** ranks staff by how much they have agreed
  away over the period in view, as a share of what they would have taken at
  asking price — so a busy cashier isn't flagged just for selling more.

One honest limit: none of this stops a cashier quoting the full price,
collecting it, and ringing up less. The receipt makes that visible to the
customer, and the ranking makes the pattern visible to you over time, but it
cannot be prevented at the moment it happens.

## Tailor Prices

Tailors buy at their own price. Set that price on the product, mark the tailor
as a tailor, and the till does the rest.

### Setting it up

1. **On each product** (or on a fabric, where it covers every colour), fill in
   **Tailor price**. Leave it blank and tailors pay the ordinary price — so you
   only set it on the things that actually have a trade rate.
2. **On the customer**, tick **This is a tailor** — when registering them, or
   later from **Mark as tailor** on their account page. Any staff member can
   do this, so a tailor who turns up while you are out is not sent away.

   It hands them a discount on everything they ever buy, so each one is
   recorded in **Activity** as its own entry, under the name of whoever
   granted it. Worth a glance now and then.

### At the till

Attach the tailor to the sale as you would any customer. The cart shows a green
**Tailor prices · Musa Adebayo** banner, and every price on screen switches to
the trade rate. Products with no tailor price stay at their normal price.

Attaching or removing a customer re-prices the whole cart and clears any prices
agreed by hand, with a note saying so — otherwise some lines would follow the
customer and some would not, with nothing on screen to say which.

### How it fits with haggling

A tailor price is just an automatic, pre-approved agreed price. Everything from
**Agreeing Prices With Customers** still applies, measured from the tailor's
price rather than the retail one:

- A tailor can still haggle, down to your percentage below **their** price.
- The cost floor still holds — nobody sells below what the item cost.
- A tailor cannot be charged more than their price.

So if cashmere is ₦8,500 retail and ₦8,000 to tailors, with a 10% limit, a
cashier can agree anything from ₦8,000 down to ₦7,200 for a tailor.

### Why tailors are customers

Because the price follows a name. A "tailor price" button with nobody attached
is a discount any cashier could press for anyone, with no record of who
received it.

Registering them also builds the thing your shop actually wants: every tailor's
phone number, and what each of them has spent with you. The Customers page
already shows total bought and number of purchases per customer — marking
someone a tailor simply adds a badge to it.

Receipts say **Priced as: Tailor** without printing the retail price beside it.
Their price is their price; showing what everyone else pays only starts an
argument at the counter. Sales shows a **Tailor** badge on those sales.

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