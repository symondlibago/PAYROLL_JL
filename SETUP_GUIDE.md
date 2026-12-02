# Setting the payroll system up on a new computer

Start to finish on a machine that has nothing installed. Roughly 30 minutes,
most of it downloads.

## 1. Install the tools

In this order — Composer's installer looks for PHP, so XAMPP has to be first.

| | What | Note |
|---|---|---|
| 1 | **XAMPP** | Gives you PHP, MySQL and Apache in one go. Install to `C:\xampp`. |
| 2 | **Composer** | Its installer asks where PHP is — point it at `C:\xampp\php\php.exe`. |
| 3 | **Node.js** (LTS) | Then open a terminal and run `npm install -g pnpm`. |
| 4 | **Git** | For cloning the project and pulling updates later. |
| 5 | **VS Code** | Optional, but you'll want it for editing `.env`. |

### Add PHP to the PATH — do not skip this

XAMPP does **not** do it for you, and nothing below works without it.

1. Start menu → "Edit the system environment variables"
2. Environment Variables → under *System variables* select **Path** → Edit
3. New → `C:\xampp\php` → OK on all three dialogs
4. **Close every open terminal** and open a fresh one — PATH changes don't
   reach terminals that are already running

Check it worked:

```bash
php -v        # PHP 8.2.x
composer -V   # Composer 2.x
node -v       # v20 or newer
pnpm -v
git --version
```

If `php -v` says "not recognized", step 3 or step 4 didn't take.

## 2. Get the project

```bash
cd C:\
git clone https://github.com/symondlibago/PAYROLL_JL.git PAYROLL
cd PAYROLL
```

## 3. Create the database

Open the XAMPP Control Panel, press **Start** next to MySQL, then go to
<http://localhost/phpmyadmin> and run:

```sql
CREATE DATABASE payroll;
```

(You only need the Control Panel this once. Step 6 removes the need for it.)

## 4. Backend

```bash
cd backend
composer install
copy .env.example .env
php artisan key:generate
```

Open `backend\.env` and set the database section:

```env
DB_DATABASE=payroll
DB_USERNAME=root
DB_PASSWORD=
```

`DB_PASSWORD` is usually blank on a fresh XAMPP. Then:

```bash
php artisan migrate
php artisan db:seed
```

Seeding creates **one** administrator and the deduction types (SSS, PhilHealth,
Pag-IBIG, the loans, G-Bond). No employees — the payroll starts empty.

The login it creates is printed in the terminal, and comes from the four
constants at the top of `database/seeders/AdminUserSeeder.php`. Edit those
first if you want different ones. Either way, **change the password from the
Settings page after signing in** — the seeded one is in the repository, so it
is not a secret until you do.

## 5. Frontend

```bash
cd ..\frontend
pnpm install
copy .env.example .env.local
```

Use **pnpm**, not npm — `npm install` fails on this repo with a 404.

Leave `.env.local` as it is. Every line in it is a comment, and that is
deliberate: with `VITE_API_URL` unset, the app reads the hostname out of the
browser's address bar, so the same running server works from this PC *and*
from every other computer in the office. Setting it to `localhost` is the
classic way to break access for everyone else.

## 6. Make MySQL and Apache start with Windows

Run this **once**, as administrator — right-click `install-services.bat` →
**Run as administrator**, and type `YES` when it asks.

It registers the XAMPP MySQL and Apache as Windows services. Two things come
from that: they start on their own when the PC boots, and — more importantly —
Windows shuts them down *politely* instead of killing them. A killed MySQL has
to replay its redo log on the next start, and the day that replay fails is the
day the data folder has to be rebuilt by hand.

No database, config file, port or password is touched. `uninstall-services.bat`
reverses it completely.

## 7. Every day after that

Double-click **`start-payroll.bat`**. That's the whole routine — no XAMPP
Control Panel.

It starts anything that isn't already running, backs up the payroll database
into `backups\`, prints the address for the office, and runs the system.
Ctrl+C stops the payroll system and leaves MySQL and Apache up.

## 8. Letting the office in

The script prints two addresses:

```
On this computer:   http://localhost:5173
From other PCs:     http://192.168.1.7:5173
```

Give the second one to the office. A few things to know:

- **The first run will pop up a Windows Firewall prompt** for PHP and for
  Node. Tick **both** "Private networks" and "Public networks", then Allow.
  Miss this and other computers can't connect.
- The address changes if the router hands this PC a different IP. Run the
  script again to see the current one, or ask your network person for a
  reserved address.
- Everyone must be on the same network. Wi-Fi and Ethernet on the same router
  is fine; a guest network usually is not.

## Common problems

| Symptom | Cause |
|---|---|
| `php` or `composer` not recognized | PHP isn't on the PATH, or the terminal predates the change. See step 1. |
| `npm install` fails with a 404 | Use `pnpm install`. |
| "Network error" at sign-in from another PC | `VITE_API_URL` is set in `frontend\.env.local`. Comment it out and restart. |
| Other PCs can't reach it at all | Firewall prompt was dismissed. Allow `php.exe` and `node.exe` for both network types. |
| Port 5173 already in use | An old dev server is still running — close that terminal first. |
| MySQL won't start | Check the last lines of `C:\xampp\mysql\data\mysql_error.log`. If it mentions corruption, `restore-database.bat` restores from `backups\`. |
| CORS error in the console | The origin isn't allowed. Private addresses (192.168.x, 10.x) are allowed automatically; anything else needs adding to `FRONTEND_URLS`. |
| Every request 401s after signing in | Token expired — they last 12 hours. Sign in again. |
| 404 on a route that exists | Cached routes. `php artisan route:clear`. |
| "Too many attempts" at login | Rate limit: 5 per minute per IP. Wait a minute. |

## Adding more people

There's no public sign-up. An administrator adds accounts from the **Users**
page, choosing one of two kinds:

- **Administrator** — everything, including pages added in future.
- **Restricted user** — only the pages ticked in the form, and nothing else.

Accounts are deactivated, never deleted: a deleted user would leave audit-trail
entries pointing at nobody, and for payroll that history is the reason the
trail exists.

## Backups

`start-payroll.bat` dumps the payroll database into `backups\` on every run and
keeps the newest 10. The files are ordinary `mysqldump` output — importable
through phpMyAdmin exactly like an export you made yourself, or restorable in
one click with `restore-database.bat`.

They sit on the same disk as the database, so copy the folder to a USB stick or
cloud drive now and then. That's the one failure a local backup can't survive.
