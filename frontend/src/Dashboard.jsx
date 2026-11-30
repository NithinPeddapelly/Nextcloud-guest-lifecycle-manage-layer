import { useMemo, useState } from "react";
import Status from "./Status.jsx";
import { STATUSES, fmtDate, guestEmail, guestLastLogin, guestName } from "./util.js";

export default function Dashboard({ guests, onOpen, onRegister, pager }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");

  const counts = useMemo(() => {
    const c = { active: 0, review: 0, expired: 0, revoked: 0 };
    for (const g of guests) if (g.status in c) c[g.status] += 1;
    return c;
  }, [guests]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return guests.filter(
      (g) =>
        (status === "all" || g.status === status) &&
        (!q || guestName(g).toLowerCase().includes(q) || guestEmail(g).toLowerCase().includes(q))
    );
  }, [guests, query, status]);

  return (
    <>
      <div className="page-head">
        <h1>Dashboard</h1>
        <button className="primary" onClick={onRegister}>Register guest</button>
      </div>

      <section className="card summary" aria-label="Summary">
        {Object.entries(STATUSES).map(([key, { label, tone }]) => (
          <div className="stat" key={key}>
            <span className="num">{counts[key]}</span>
            <span className="label"><span className={`dot ${tone}`} aria-hidden="true" />{label}</span>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="toolbar">
          <label className="grow" htmlFor="search">
            Search by name or email
            <input id="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <label htmlFor="status-filter">
            Status
            <select id="status-filter" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All</option>
              {Object.entries(STATUSES).map(([key, { label }]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Owner</th>
                <th scope="col">Access expires</th>
                <th scope="col">Last login</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((g) => (
                <tr key={g.id}>
                  <td>
                    <button className="link" onClick={() => onOpen(g.id)}>{guestName(g)}</button>
                    {g.nextcloud_lookup_failed && <small className="error">Not found in Nextcloud</small>}
                  </td>
                  <td>{guestEmail(g)}</td>
                  <td>{g.owner}</td>
                  <td>{fmtDate(g.expires_at)}</td>
                  <td>{fmtDate(guestLastLogin(g))}</td>
                  <td><Status value={g.status} /></td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr><td colSpan="6" className="empty">{guests.length === 0 ? "No guests are registered yet." : "No guests match."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {pager}
      </section>
    </>
  );
}
