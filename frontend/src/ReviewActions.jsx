import { useState } from "react";
import Modal from "./Modal.jsx";
import { guestName } from "./util.js";

// Renew, keep or revoke one guest. Every decision can carry a reason.
export default function ReviewActions({ api, guest, onDone }) {
  const [reason, setReason] = useState("");
  const [expiry, setExpiry] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(decision) {
    setBusy(true);
    setError("");
    try {
      await api.reviewGuest(guest.id, {
        decision,
        reason: reason.trim() || undefined,
        new_expires_at: decision === "renew" ? expiry : undefined,
      });
      setConfirming(false);
      setReason("");
      setExpiry("");
      onDone();
    } catch (err) {
      setConfirming(false);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const id = `reason-${guest.id}`;
  return (
    <div className="card" style={{ boxShadow: "none" }}>
      <h3>Decision</h3>
      <div className="fields">
        <label htmlFor={id}>
          Reason (optional)
          <input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <label htmlFor={`${id}-date`}>
          New expiry date (to renew)
          <input id={`${id}-date`} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </label>
      </div>
      <div className="row">
        <button className="primary" disabled={busy || !expiry} onClick={() => decide("renew")}>Renew</button>
        <button disabled={busy} onClick={() => decide("keep")}>Keep</button>
        <button className="danger" disabled={busy} onClick={() => setConfirming(true)}>Revoke</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <Modal open={confirming} onClose={() => setConfirming(false)} title="Revoke access?">
        <form method="dialog" onSubmit={(e) => e.preventDefault()}>
          <p>
            {guestName(guest)} will be disabled in Nextcloud and marked revoked here. This is recorded in the
            history{reason.trim() ? ` with the reason "${reason.trim()}"` : ""}.
          </p>
          <div className="row end">
            <button type="button" onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className="danger" disabled={busy} onClick={() => decide("revoke")}>
              Revoke access
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
