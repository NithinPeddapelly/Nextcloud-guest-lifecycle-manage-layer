const BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

export function createApi(token) {
  async function request(path, options = {}) {
    const res = await fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return body;
  }

  return {
    listGuests: (limit = 50, offset = 0) => request(`/api/guests?limit=${limit}&offset=${offset}`),
    listUntracked: () => request("/api/guests/untracked"),
    listOwners: () => request("/api/guests/owners"),
    registerGuest: (data) => request("/api/guests", { method: "POST", body: JSON.stringify(data) }),
    reviewGuest: (id, data) =>
      request(`/api/guests/${id}/review`, { method: "PATCH", body: JSON.stringify(data) }),
    history: (id) => request(`/api/guests/${id}/history`),
  };
}
