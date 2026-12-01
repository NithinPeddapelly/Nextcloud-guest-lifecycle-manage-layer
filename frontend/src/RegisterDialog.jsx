import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";

const EMPTY = { nextcloud_user_id: "", email: "", display_name: "", owner: "", purpose: "", expires_at: "" };

// Starts lifecycle tracking for a guest that already exists in Nextcloud.
export default function RegisterDialog({ api, open, onClose, onDone }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [owners, setOwners] = useState([]);
  const [untracked, setUntracked] = useState([]);
  const [untrackedError, setUntrackedError] = useState("");
  const [ownersError, setOwnersError] = useState("");
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  useEffect(() => {
    if (!open) return;
    setOwnersError("");
    setUntrackedError("");
    api.listUntracked().then(setUntracked).catch((err) => setUntrackedError(err.message));
    api.listOwners().then(setOwners).catch((err) => setOwnersError(err.message));
  }, [open, api]);

  function pickGuest(e) {
    const g = untracked.find((u) => u.id === e.target.value);
    setForm(g
      ? { ...form, nextcloud_user_id: g.id, email: g.email, display_name: g.name }
      : { ...form, nextcloud_user_id: "", email: "", display_name: "" });
  }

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
          <label htmlFor="r-id" className="wide">Guest (required)
            <select id="r-id" value={form.nextcloud_user_id} onChange={pickGuest} required>
              <option value="">{untracked.length ? "Select a guest from Nextcloud…" : "No untracked guests found"}</option>
              {untracked.map((g) => (
                <option key={g.id} value={g.id}>{g.name || g.id.slice(0, 8)} · {g.email || "no email"}</option>
              ))}
            </select>
            {untrackedError && <span className="error">{untrackedError}</span>}
            {form.nextcloud_user_id && <span className="muted mono id-line">{form.nextcloud_user_id}</span>}
          </label>
          <label htmlFor="r-email">Email (required)
            <input id="r-email" type="email" value={form.email} onChange={set("email")} required />
          </label>
          <label htmlFor="r-name">Display name
            <input id="r-name" value={form.display_name} onChange={set("display_name")} />
          </label>
          <label htmlFor="r-owner">Owner (required)
            <select id="r-owner" value={form.owner} onChange={set("owner")} required>
              <option value="">Select an owner…</option>
              {owners.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}
            </select>
            {ownersError && <span className="error">{ownersError}</span>}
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
