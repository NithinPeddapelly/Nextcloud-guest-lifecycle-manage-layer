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

// Runs fn with fetch answering the users/details call and console.error silenced.
async function withDetails(users, fn) {
  const originals = { fetch: global.fetch, error: console.error };
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ ocs: { meta: { statuscode: 200 }, data: { users } } }),
  });
  console.error = () => {};
  try {
    return await fn();
  } finally {
    global.fetch = originals.fetch;
    console.error = originals.error;
  }
}

const USERS = {
  "g-1": { displayname: "Logan", email: "logan@test.com", enabled: true, groups: ["guest_app"] },
  "g-2": { displayname: "Mia", email: "mia@test.com", enabled: false, groups: ["guest_app"] },
  "u-1": { displayname: "Zed Admin", email: "zed@test.com", enabled: true, groups: ["admin"] },
  "u-2": { displayname: "Alice", email: "alice@test.com", enabled: true, groups: [] },
  "u-3": { displayname: "Gone", email: "gone@test.com", enabled: false, groups: [] },
};

test("listGuestAccounts returns only guest_app members with registration details", async () => {
  const accounts = await withDetails(USERS, () => nextcloud.listGuestAccounts());
  assert.deepEqual(accounts, [
    { id: "g-1", email: "logan@test.com", name: "Logan", enabled: true },
    { id: "g-2", email: "mia@test.com", name: "Mia", enabled: false },
  ]);
});

test("listInternalUsers returns enabled non-guests sorted by name", async () => {
  const owners = await withDetails(USERS, () => nextcloud.listInternalUsers());
  assert.deepEqual(owners, [
    { id: "u-2", name: "Alice" },
    { id: "u-1", name: "Zed Admin" },
  ]);
});

test("untracked guests exclude the ones already registered", async () => {
  const original = pool.query;
  pool.query = async () => ({ rows: [{ nextcloud_user_id: "g-1" }] });
  const res = response();
  try {
    await withDetails(USERS, () => controllers.listUntracked({}, res));
  } finally {
    pool.query = original;
  }
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.map((g) => g.id), ["g-2"]);
});

test("untracked guests is empty when every guest is registered", async () => {
  const original = pool.query;
  pool.query = async () => ({ rows: [{ nextcloud_user_id: "g-1" }, { nextcloud_user_id: "g-2" }] });
  const res = response();
  try {
    await withDetails(USERS, () => controllers.listUntracked({}, res));
  } finally {
    pool.query = original;
  }
  assert.deepEqual(res.body, []);
});

test("picker endpoints answer 502 when Nextcloud is unreachable", async () => {
  const originals = { fetch: global.fetch, error: console.error };
  global.fetch = async () => {
    throw new Error("connect refused");
  };
  console.error = () => {};
  const untracked = response();
  const owners = response();
  const query = pool.query;
  pool.query = async () => ({ rows: [] });
  try {
    await controllers.listUntracked({}, untracked);
    await controllers.listOwners({}, owners);
  } finally {
    global.fetch = originals.fetch;
    console.error = originals.error;
    pool.query = query;
  }
  assert.equal(untracked.statusCode, 502);
  assert.equal(owners.statusCode, 502);
});
