export const STATUSES = {
  active: { label: "Active", tone: "ok" },
  review: { label: "In review", tone: "warn" },
  expired: { label: "Expired", tone: "danger" },
  revoked: { label: "Revoked", tone: "muted" },
};

export const fmtDate = (value) =>
  value ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—";

export const fmtDateTime = (value) =>
  new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export const guestName = (g) => g.live_display_name || g.display_name || g.email;
export const guestEmail = (g) => g.live_email || g.email;
export const guestLastLogin = (g) => g.live_last_login || g.last_known_login;
