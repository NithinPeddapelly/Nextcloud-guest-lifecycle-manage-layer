import { useState } from "react";
import Modal from "./Modal.jsx";

const EMPTY = { nextcloud_user_id: "", email: "", display_name: "", owner: "", purpose: "", expires_at: "" };

// Starts lifecycle tracking for a guest that already exists in Nextcloud.
export default function RegisterDialog({ api, open, onClose, onDone }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.registerGuest({ ...form, expires_at: form.expires_at || null });
      setForm(EMPTY);
      onDone();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Register guest">
      <form onSubmit={submit}>
        <p className="muted">Guests are created in Nextcloud. Registering starts lifecycle tracking for one that already exists.</p>
        <div className="fields">
          <label htmlFor="r-id">Nextcloud user ID (required)
            <input id="r-id" className="mono" value={form.nextcloud_user_id} onChange={set("nextcloud_user_id")} required />
          </label>
          <label htmlFor="r-email">Email (required)
            <input id="r-email" type="email" value={form.email} onChange={set("email")} required />
          </label>
          <label htmlFor="r-name">Display name
            <input id="r-name" value={form.display_name} onChange={set("display_name")} />
          </label>
          <label htmlFor="r-owner">Owner (required)
            <input id="r-owner" value={form.owner} onChange={set("owner")} required />
          </label>
          <label htmlFor="r-purpose">Purpose
            <input id="r-purpose" value={form.purpose} onChange={set("purpose")} />
          </label>
          <label htmlFor="r-expiry">Access expires
            <input id="r-expiry" type="date" value={form.expires_at} onChange={set("expires_at")} />
          </label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row end">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>Register</button>
        </div>
      </form>
    </Modal>
  );
}
