# Nextcloud Guest Lifecycle Manager

A governance layer for external guest access in Nextcloud.

Nextcloud lets users share files with external guests, but it has no lifecycle controls: nothing tracks who is responsible for a guest, when access should end, or whether an unused guest should be reviewed or removed (see [nextcloud/server#61398](https://github.com/nextcloud/server/issues/61398)). This project adds those controls around Nextcloud without replacing anything it already does.

## Features

- **Guest tracking.** Register guests that already exist in Nextcloud and see them with live details (last login, enabled state) pulled from Nextcloud.
- **Ownership.** Every guest has an owner, picked from Nextcloud's internal users.
- **Expiry dates.** Set when a guest's access should end.
- **Automatic reviews.** Hourly jobs flag guests who are approaching expiry or have been inactive, and record why.
- **Renew or revoke.** A reviewer renews access with a reason and a new expiry date, or revokes it. A revoke only counts once Nextcloud confirms the account is disabled.
- **History.** Every lifecycle step is stored with who, what, when and why.

## Stack

- Node.js 20 and Express backend
- PostgreSQL 16 for lifecycle state
- Nextcloud OCS API for guest and login information
- React (Vite) admin dashboard in `frontend/` (see `frontend/README.md`)
- Docker Compose
- Hourly in-process scheduler (built-in `setInterval`)

## Local setup

1. Copy the root `.env.example` to `.env` and set `APP_DB_PASSWORD`.
2. Copy `backend/.env.example` to `backend/.env`.
3. In `backend/.env`, replace the placeholder `ADMIN_TOKEN` with a unique, long random token. This is the token you sign in to the dashboard with.
4. Set `NEXTCLOUD_ADMIN_USER` to the Nextcloud admin username and `NEXTCLOUD_APP_PASSWORD` to that user's app password.
5. Set `NEXTCLOUD_BASE_URL` in `backend/.env` to your Nextcloud URL (for example, `https://cloud.example.com`). HTTPS is required, except for local hosts such as `localhost` or a Compose service named `nextcloud`. This stack does not include a Nextcloud service, so the backend container needs network access to that URL and must trust its TLS certificate. Inside the container, `localhost` means the container itself, not your machine.
6. Set `APP_DB_HOST=app-db` in the root `.env` for Compose, and keep `APP_DB_HOST=localhost` in `backend/.env` for direct runs outside Docker. `APP_DB_NAME`, `APP_DB_USER`, `APP_DB_PASSWORD` and `APP_DB_PORT` must match in both files.
7. Set `CORS_ORIGIN=http://localhost:3000` in `backend/.env` so the dashboard can call the API.
8. Start the database and backend with `docker compose up -d app-db backend`.
9. Start the dashboard with `npm run dev` and open http://localhost:3000.

The environment files are local secrets and must not be committed.

### Policy settings

Set these in `backend/.env`:

| Variable | Default | Meaning |
|---|---|---|
| `INACTIVITY_THRESHOLD_DAYS` | 30 | Days without a login before a guest is flagged |
| `EXPIRY_WARNING_DAYS` | 7 | Days before expiry when a guest is flagged |

## API

All routes are under `/api/guests` and require `Authorization: Bearer <ADMIN_TOKEN>`. `GET /health` is open.

| Route | Purpose |
|---|---|
| `GET /` | List tracked guests, paginated, with live Nextcloud details |
| `GET /owners` | Internal Nextcloud users that can be chosen as owner |
| `GET /untracked` | Guests in Nextcloud that are not registered yet |
| `POST /` | Register a guest for lifecycle tracking |
| `PATCH /:id/review` | Renew or revoke a guest |
| `GET /:id/history` | Lifecycle history for a guest |

## Tests

```
npm test
```

Runs the backend test suite.

## Project structure

```
├── backend/          Express API, scheduled jobs, database schema, tests
├── frontend/         React admin dashboard
├── docker-compose.yml
└── package.json      Root scripts: dev, build, start:backend, test
```
