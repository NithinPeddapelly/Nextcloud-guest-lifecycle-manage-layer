const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.APP_DB_HOST ||= "app-db";
process.env.APP_DB_PORT ||= "5432";
process.env.APP_DB_NAME ||= "guest_lifecycle_test";
process.env.APP_DB_USER ||= "test_user";
process.env.APP_DB_PASSWORD ||= "test_password";
process.env.NEXTCLOUD_BASE_URL ||= "http://nextcloud";
process.env.NEXTCLOUD_ADMIN_USER ||= "test_admin";
process.env.NEXTCLOUD_APP_PASSWORD ||= "test_app_password";

const { pool } = require("../src/config/db");
const controllers = require("../src/controllers/guestsController");
const nextcloud = require("../src/services/nextcloud");

const ID = "00000000-0000-4000-8000-000000000003";

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

// Runs reviewGuest with stubbed pool and Nextcloud, recording the order of events.
async function revoke({ guestRows = [{ nextcloud_user_id: "nc-user-1" }], disable, failUpdate = false } = {}) {
  const events = [];
  const client = {
    async query(sql, params) {
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") {
        events.push(sql);
        return;
      }
      if (sql.startsWith("UPDATE guests")) {
        events.push("db-update");
        if (failUpdate) throw new Error("update failed");
        return { rows: [{ id: ID, status: "revoked" }] };
      }
      if (sql.startsWith("INSERT INTO lifecycle_history")) {
        events.push(`history:${params[1]}:${params[2]}:${params[3]}`);
        return;
      }
      throw new Error(`unexpected SQL: ${sql}`);
    },
    release() {},
  };
  const originals = { query: pool.query, connect: pool.connect, disableUser: nextcloud.disableUser, error: console.error };
  pool.query = async (sql) => {
    events.push("lookup");
    return { rows: guestRows };
  };
  pool.connect = async () => {
    events.push("connect");
    return client;
  };
  nextcloud.disableUser = async (userId) => {
    events.push(`nextcloud-disable:${userId}`);
    if (disable) return disable();
  };
  console.error = () => {};
  const res = response();
  try {
    await controllers.reviewGuest(
      { adminUser: "admin", params: { id: ID }, body: { decision: "revoke", reason: "left the project" } },
      res
    );
  } finally {
    pool.query = originals.query;
    pool.connect = originals.connect;
    nextcloud.disableUser = originals.disableUser;
    console.error = originals.error;
  }
  return { res, events };
}

test("revoke disables the guest in Nextcloud before any database write", async () => {
  const { res, events } = await revoke();
  assert.equal(res.statusCode, 200);
  assert.deepEqual(events, [
    "lookup",
    "nextcloud-disable:nc-user-1",
    "connect",
    "BEGIN",
    "db-update",
    "history:revoke:admin:left the project",
    "COMMIT",
  ]);
});

test("revoke leaves the guest untouched and returns 502 when Nextcloud refuses", async () => {
  const { res, events } = await revoke({
    disable: () => {
      throw new Error("Nextcloud request failed with status 500");
    },
  });
  assert.equal(res.statusCode, 502);
  assert.match(res.body.error, /not revoked/);
  assert.deepEqual(events, ["lookup", "nextcloud-disable:nc-user-1"]);
});

test("revoke of an unknown guest returns 404 without calling Nextcloud", async () => {
  const { res, events } = await revoke({ guestRows: [] });
  assert.equal(res.statusCode, 404);
  assert.deepEqual(events, ["lookup"]);
});

test("a database failure after a successful disable rolls back and reports 500 so the revoke can be retried", async () => {
  const { res, events } = await revoke({ failUpdate: true });
  assert.equal(res.statusCode, 500);
  assert.ok(events.includes("nextcloud-disable:nc-user-1"));
  assert.ok(events.includes("ROLLBACK"));
  assert.ok(!events.some((e) => e.startsWith("history:")));
});

test("keep and renew never call Nextcloud", async () => {
  const originals = { connect: pool.connect, disableUser: nextcloud.disableUser };
  nextcloud.disableUser = async () => assert.fail("only revoke may disable");
  pool.connect = async () => ({
    async query(sql) {
      if (sql.startsWith("UPDATE guests")) return { rows: [{ id: ID, status: "active" }] };
      return;
    },
    release() {},
  });
  try {
    for (const body of [{ decision: "keep" }, { decision: "renew", new_expires_at: "2030-01-01" }]) {
      const res = response();
      await controllers.reviewGuest({ adminUser: "admin", params: { id: ID }, body }, res);
      assert.equal(res.statusCode, 200);
    }
  } finally {
    pool.connect = originals.connect;
    nextcloud.disableUser = originals.disableUser;
  }
});

test("disableUser and enableUser send an authenticated PUT to the verified provisioning endpoints", async () => {
  const originalFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, options) => {
    seen.push({ url: String(url), method: options.method, headers: options.headers });
    return { ok: true, status: 200, json: async () => ({ ocs: { meta: { status: "ok", statuscode: 200 }, data: [] } }) };
  };
  try {
    await nextcloud.disableUser("a b/c");
    await nextcloud.enableUser("guest-1");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(seen[0].method, "PUT");
  assert.match(seen[0].url, /\/ocs\/v2\.php\/cloud\/users\/a%20b%2Fc\/disable\?format=json$/);
  assert.match(seen[1].url, /\/cloud\/users\/guest-1\/enable\?format=json$/);
  assert.equal(seen[0].headers["OCS-APIRequest"], "true");
  assert.match(seen[0].headers.Authorization, /^Basic /);
});

test("disableUser rejects an HTTP error and an OCS refusal", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({}) });
    await assert.rejects(nextcloud.disableUser("missing"), /status 400/);

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ocs: { meta: { status: "failure", statuscode: 101 } } }),
    });
    await assert.rejects(nextcloud.disableUser("odd"), /not accepted/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
