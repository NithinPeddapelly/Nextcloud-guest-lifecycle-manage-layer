import { useCallback, useEffect, useMemo, useState } from "react";
import { createApi } from "./api.js";
import Dashboard from "./Dashboard.jsx";
import GuestDetail from "./GuestDetail.jsx";
import RegisterDialog from "./RegisterDialog.jsx";
import Reviews from "./Reviews.jsx";

const PAGE_SIZE = 200; // the API maximum, so the summary counts cover every guest for typical sizes

function SignIn({ onSignIn }) {
  const [value, setValue] = useState("");
  return (
    <main className="signin">
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) onSignIn(value.trim());
        }}
      >
        <h1>Guest Lifecycle</h1>
        <label htmlFor="token">
          Admin token
          <input id="token" type="password" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        </label>
        <button className="primary" type="submit">Sign in</button>
      </form>
    </main>
  );
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("adminToken") || "");
  const api = useMemo(() => (token ? createApi(token) : null), [token]);
  const [guests, setGuests] = useState([]);
  const [offset, setOffset] = useState(0);
  const [view, setView] = useState({ name: "dashboard" });
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState("");

  const signOut = useCallback(() => {
    sessionStorage.removeItem("adminToken");
    setToken("");
    setGuests([]);
    setView({ name: "dashboard" });
  }, []);

  const load = useCallback(async () => {
    if (!api) return;
    try {
      setGuests(await api.listGuests(PAGE_SIZE, offset));
      setError("");
    } catch (err) {
      if (err.status === 401) return signOut();
      setError(err.message);
    }
  }, [api, offset, signOut]);

  useEffect(() => { load(); }, [load]);

  if (!api) {
    return <SignIn onSignIn={(t) => { sessionStorage.setItem("adminToken", t); setToken(t); }} />;
  }

  const inReview = guests.filter((g) => g.status === "review").length;
  const detail = view.name === "detail" ? guests.find((g) => g.id === view.id) : null;
  const nav = view.name === "reviews" ? "reviews" : "dashboard";

  const pager = (offset > 0 || guests.length === PAGE_SIZE) && (
    <div className="row">
      <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</button>
      <button disabled={guests.length < PAGE_SIZE} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
      <small>Showing {offset + 1}–{offset + guests.length}</small>
    </div>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <p className="brand">Guest Lifecycle</p>
        <nav className="nav" aria-label="Main">
          <button aria-current={nav === "dashboard" ? "page" : undefined} onClick={() => setView({ name: "dashboard" })}>
            Dashboard
          </button>
          <button aria-current={nav === "reviews" ? "page" : undefined} onClick={() => setView({ name: "reviews" })}>
            Reviews {inReview > 0 && <span className="count-pill">{inReview}</span>}
          </button>
        </nav>
        <span className="spacer" />
        <button className="link" style={{ padding: "8px 12px" }} onClick={signOut}>Sign out</button>
      </aside>

      <main className="content">
        {error && <p className="error" role="alert">{error}</p>}
        {view.name === "dashboard" && (
          <Dashboard guests={guests} pager={pager} onRegister={() => setRegistering(true)} onOpen={(id) => setView({ name: "detail", id })} />
        )}
        {view.name === "reviews" && (
          <Reviews api={api} guests={guests} onChanged={load} onOpen={(id) => setView({ name: "detail", id })} />
        )}
        {view.name === "detail" && detail && (
          <GuestDetail api={api} guest={detail} onChanged={load} onBack={() => setView({ name: "dashboard" })} />
        )}
        {view.name === "detail" && !detail && (
          <p className="muted">That guest is not on this page. <button className="link" onClick={() => setView({ name: "dashboard" })}>Back to the dashboard</button></p>
        )}
      </main>

      <RegisterDialog api={api} open={registering} onClose={() => setRegistering(false)} onDone={load} />
    </div>
  );
}
