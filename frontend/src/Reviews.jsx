import { useEffect, useState } from "react";
import ReviewActions from "./ReviewActions.jsx";
import { fmtDate, guestEmail, guestLastLogin, guestName } from "./util.js";

// Reason of the most recent flagged_for_review entry. History arrives newest first.
export function flagReason(history) {
  return history?.find((h) => h.action === "flagged_for_review")?.reason || null;
}

export default function Reviews({ api, guests, onOpen, onChanged }) {
  const pending = guests.filter((g) => g.status === "review");
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all(pending.map((g) => api.history(g.id).then((h) => [g.id, flagReason(h)])))
      .then((pairs) => !cancelled && setReasons(Object.fromEntries(pairs)))
      .catch((err) => !cancelled && setError(err.message));
    return () => { cancelled = true; };
    // pending is derived from guests; its ids are what matter here
  }, [api, pending.map((g) => g.id).join(",")]);

  return (
    <>
      <div className="page-head"><h1>Reviews</h1></div>
      {error && <p className="error" role="alert">{error}</p>}
      {pending.length === 0 && (
        <div className="card"><p className="empty">Nothing is waiting for review.</p></div>
      )}
      <div className="review-list">
        {pending.map((g) => (
          <article className="card" key={g.id} aria-label={`Review ${guestName(g)}`}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <h2>{guestName(g)}</h2>
                <small>{guestEmail(g)}</small>
              </div>
              <button className="link" onClick={() => onOpen(g.id)}>View history</button>
            </div>
            <p className="flag"><strong>Why flagged:</strong> {reasons[g.id] || "No reason recorded"}</p>
            <dl className="facts">
              <div><dt>Last login</dt><dd>{fmtDate(guestLastLogin(g))}</dd></div>
              <div><dt>Access expires</dt><dd>{fmtDate(g.expires_at)}</dd></div>
              <div><dt>Owner</dt><dd>{g.owner}</dd></div>
              <div><dt>Purpose</dt><dd>{g.purpose || "—"}</dd></div>
            </dl>
            <ReviewActions api={api} guest={g} onDone={onChanged} />
          </article>
        ))}
      </div>
    </>
  );
}
