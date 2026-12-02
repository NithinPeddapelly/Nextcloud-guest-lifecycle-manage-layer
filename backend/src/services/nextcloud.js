const baseUrl = new URL(process.env.NEXTCLOUD_BASE_URL || "http://localhost:8080");
const localHttpHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "nextcloud", "host.docker.internal"]);
if (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && localHttpHosts.has(baseUrl.hostname))) {
  throw new Error("NEXTCLOUD_BASE_URL must use HTTPS outside local or private Compose networking");
}

const user = process.env.NEXTCLOUD_ADMIN_USER;
const password = process.env.NEXTCLOUD_APP_PASSWORD;
if (!user || !password) throw new Error("NEXTCLOUD_ADMIN_USER and NEXTCLOUD_APP_PASSWORD must be set");
const REQUEST_TIMEOUT_MS = 10_000;
const headers = {
  "OCS-APIRequest": "true",
  Authorization: "Basic " + Buffer.from(user + ":" + password).toString("base64"),
};

async function request(path, method = "GET") {
  let res;
  try {
    const url = new URL(baseUrl);
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
    url.search = "format=json";
    res = await fetch(url, {
      method,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    if (err.name === "AbortError" || err.name === "TimeoutError") {
      throw new Error(`Nextcloud request timed out: ${path}`, { cause: err });
    }
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Nextcloud request failed with status ${res.status}: ${path}`);
  }
  return res.json();
}

/**
 * Fetch a single user's (guest's) full OCS record — includes lastLogin,
 * lastLoginTimestamp, firstLoginTimestamp. Confirmed working against a
 * local test instance; see docs/setup-log.md.
 */
async function getUser(userId) {
  const data = await request(`/ocs/v2.php/cloud/users/${encodeURIComponent(userId)}`);
  return data?.ocs?.data;
}

/**
 * List guest user IDs via the "guest_app" group membership endpoint.
 * NOTE: this specific endpoint has not been curl-tested yet (unlike
 * getUser, which was). Confirm the group name and response shape against
 * a real instance before relying on this — see docs/setup-log.md's
 * "still to verify" section.
 */
async function listGuestUserIds() {
  const data = await request("/ocs/v2.php/cloud/groups/guest_app");
  return data?.ocs?.data?.users || [];
}

/**
 * Internal (non-guest) accounts that can own a guest: enabled users who are
 * not in the guest_app group. Returns [{ id, name }] sorted by name.
 */
async function listInternalUsers() {
  const data = await request("/ocs/v2.php/cloud/users/details");
  const users = data?.ocs?.data?.users || {};
  return Object.entries(users)
    .filter(([, u]) => u.enabled && !(u.groups || []).includes("guest_app"))
    .map(([id, u]) => ({ id, name: u.displayname || id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every account in the guest_app group with the details needed to register it.
 * Returns [{ id, email, name, enabled }].
 */
async function listGuestAccounts() {
  const data = await request("/ocs/v2.php/cloud/users/details");
  const users = data?.ocs?.data?.users || {};
  return Object.entries(users)
    .filter(([, u]) => (u.groups || []).includes("guest_app"))
    .map(([id, u]) => ({ id, email: u.email || "", name: u.displayname || "", enabled: !!u.enabled }));
}

/**
 * Changes whether a guest account can log in. Uses the provisioning API's
 * disable/enable calls, which are reversible and idempotent (verified against
 * the local instance, see media/context/architecture-context.md). The account,
 * its shares and its history are left alone; deleting a user is never done here.
 */
async function setUserEnabled(userId, enabled) {
  const action = enabled ? "enable" : "disable";
  const data = await request(`/ocs/v2.php/cloud/users/${encodeURIComponent(userId)}/${action}`, "PUT");
  if (data?.ocs?.meta?.statuscode !== 200) {
    throw new Error(`Nextcloud ${action} was not accepted for ${userId}`);
  }
}

const disableUser = (userId) => setUserEnabled(userId, false);
const enableUser = (userId) => setUserEnabled(userId, true);

module.exports = { getUser, listGuestUserIds, listInternalUsers, listGuestAccounts, disableUser, enableUser };
