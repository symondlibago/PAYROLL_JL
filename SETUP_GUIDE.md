# Quick Setup

## 1. Database

```sql
CREATE DATABASE payroll;
```

## 2. Backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Edit `.env`:

```env
DB_DATABASE=payroll
DB_USERNAME=root
DB_PASSWORD=your_password

FRONTEND_URLS=http://localhost:5173
```

The admin account is not set here. Its four values live at the top of
`backend/database/seeders/AdminUserSeeder.php` — edit them before seeding, or
take the defaults and change the password from Settings afterwards.

```bash
php artisan migrate
php artisan db:seed
php artisan serve --port=8000
```

Copy the generated admin password from the terminal before closing it.

## 3. Frontend

```bash
cd frontend
pnpm install
cp .env.example .env.local
pnpm dev
```

Use **pnpm**, not npm — the repo pins `pnpm@10.4.1` and `node_modules` is a
pnpm tree.

## 4. Sign in

Open the URL Vite prints (http://localhost:5173 by default) and sign in with
either the admin **username** or **email**, plus the password the seeder
printed.

Those credentials come from the four constants at the top of
`backend/database/seeders/AdminUserSeeder.php`. Change the password from the
Settings page once you are in — it is in the repository, so it is not a secret
until you do.

## 5. Add your employees

Seeding creates no employees. Add them from the Employees page, or import your
existing list, before running the first payroll.

## Common problems

| Symptom | Cause |
|---|---|
| CORS error in the browser console | The frontend's origin is not in `FRONTEND_URLS`. It must match scheme, host and port exactly. |
| Every request 401s right after signing in | Token expired (12h), or `VITE_API_URL` points somewhere else. |
| 404 on a route you just added | Cached routes — run `php artisan route:clear`. |
| Old UI keeps appearing after a change | A service worker from the removed PWA plugin. DevTools → Application → Service Workers → Unregister, then hard reload. |
| `npm install` fails with a 404 | Use `pnpm install`. |
| Login says "Too many attempts" | Rate limit: 5 per minute per IP + identifier. Wait a minute. |

## Creating more accounts

There is no public sign-up. An admin creates accounts:

```
POST /api/users
{ "name": "...", "username": "...", "email": "...",
  "password": "...", "password_confirmation": "...", "role": "admin|staff" }
```

`staff` is read-only; `admin` can process payroll and manage employees.
