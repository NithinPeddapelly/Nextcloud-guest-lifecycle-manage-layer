# Frontend

React (Vite) admin dashboard for the Nextcloud Guest Lifecycle Manager. It only shows what the backend API provides.

- **Dashboard**: summary counts (active, in review, expired, revoked), a guest table with search by name or email and a status filter, and a Register guest dialog.
- **Reviews**: guests flagged for review, each with the reason it was flagged, last login, expiry, owner and purpose. Renew (needs a new expiry date), Keep, or Revoke (confirmed in a dialog). Every decision can carry a reason.
- **Guest detail**: the guest's fields and full history, newest first, with the same decision actions.

Revoking a guest also disables their account in Nextcloud. If Nextcloud cannot be reached the guest stays unrevoked and an error is shown.

The look follows the Apple design language: system fonts, grayscale surfaces with one accent colour, light and dark themes from the system setting, no UI or icon library. All colours are tokens at the top of `src/styles.css`.

## Development

```
cp .env.example .env
npm install
npm run dev     # http://localhost:3000
```

Sign in with the backend `ADMIN_TOKEN`; it is kept in `sessionStorage` only. The backend must list `http://localhost:3000` in `CORS_ORIGIN`, and `VITE_API_URL` points at the backend (default `http://localhost:4000`).
