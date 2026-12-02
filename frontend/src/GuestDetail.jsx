import { useEffect, useState } from "react";
import ReviewActions from "./ReviewActions.jsx";
import Status from "./Status.jsx";
import { fmtDate, fmtDateTime, guestEmail, guestLastLogin, guestName } from "./util.js";

export default function GuestDetail({ api, guest, onBack, onChanged }) {
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    api.history(guest.id).then(setHistory).catch((err) => setError(err.message));
  }, [api, guest.id, guest.status, guest.last_reviewed_at]);

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link" onClick={onBack}>‹ Back</button>
          <h1>{guestName(guest)}</h1>
        </div>
        <Status value={guest.status} />
      </div>

      <section className="card">
        <dl className="facts">
          <div><dt>Email</dt><dd>{guestEmail(guest)}</dd></div>
          <div><dt>Owner</dt><dd>{guest.owner}</dd></div>
          <div><dt>Purpose</dt><dd>{guest.purpose || "—"}</dd></div>
          <div><dt>Access expires</dt><dd>{fmtDate(guest.expires_at)}</dd></div>
          <div><dt>Last login</dt><dd>{fmtDate(guestLastLogin(guest))}</dd></div>
          <div><dt>Registered</dt><dd>{fmtDate(guest.created_at)}</dd></div>
          <div><dt>Nextcloud user ID</dt><dd className="mono">{guest.nextcloud_user_id}</dd></div>
        </dl>
        {guest.nextcloud_lookup_failed && <p className="error">Not found in Nextcloud</p>}
      </section>

      <ReviewActions api={api} guest={guest} onDone={onChanged} />

      <section className="card">
        <h2>History</h2>
        {error && <p className="error" role="alert">{error}</p>}
        <ul className="history">
          {history.map((h) => (
            <li key={h.id}>
              <span><strong>{h.action.replaceAll("_", " ")}</strong> by {h.performed_by}</span>
              <small>{fmtDateTime(h.occurred_at)}{h.reason ? ` · ${h.reason}` : ""}</small>
            </li>
          ))}
          {history.length === 0 && !error && <li className="muted">No history yet.</li>}
        </ul>
      </section>
    </>
  );
}
