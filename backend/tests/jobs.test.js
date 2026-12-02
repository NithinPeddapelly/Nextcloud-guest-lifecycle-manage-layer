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
process.env.INACTIVITY_THRESHOLD_DAYS = "30";

const { pool } = require("../src/config/db");
const nextcloud = require("../src/services/nextcloud");
const { checkInactivity } = require("../src/jobs/inactivityCheck");
const { guardedRunner } = require("../src/jobs");
const { mapWithConcurrency } = require("../src/util/concurrency");

const DAY = 24 * 60 * 60 * 1000;

function makeClient(record) {
  return {
    async query(sql, params) {
      if (sql.includes("SET status = 'review'")) {
        record.updates.push(params);
        return { rows: [{ id: params[1] }] };
      }
      if (sql.startsWith("INSERT INTO lifecycle_history")) {
        record.reasons.push(params[1]);
      }
      return { rows: [] };
    },
    release() {},
  };
}

async function runInactivity(guests, getUser) {
  const record = { updates: [], reasons: [] };
  const originalQuery = pool.query;
  const originalConnect = pool.connect;
  const originalGetUser = nextcloud.getUser;
  pool.query = async () => ({ rows: guests });
  pool.connect = async () => makeClient(record);
  nextcloud.getUser = getUser;
  try {
    await checkInactivity();
  } finally {
    pool.query = originalQuery;
    pool.connect = originalConnect;
    nextcloud.getUser = originalGetUser;
  }
  return record;
}

test("guarded job runner skips a tick while the previous run is still going", async () => {
  let started = 0;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const run = guardedRunner("test job", async () => {
    started++;
    await gate;
  });

  const first = run();
  await run(); // overlapping tick, must be skipped
  assert.equal(started, 1);

  release();
  await first;
  await run(); // after completion, a new run is allowed
  assert.equal(started, 2);
});

test("guarded job runner survives a failing job and allows the next run", async () => {
  let started = 0;
  const run = guardedRunner("failing job", async () => {
    started++;
    throw new Error("boom");
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    await run();
    await run();
  } finally {
    console.error = originalError;
  }
  assert.equal(started, 2);
});

test("mapWithConcurrency never exceeds its limit and keeps result order", async () => {
  let inFlight = 0;
  let peak = 0;
  const items = Array.from({ length: 20 }, (_, i) => i);
  const results = await mapWithConcurrency(items, 5, async (n) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 2));
    inFlight--;
    return n * 2;
  });
  assert.equal(peak, 5);
  assert.deepEqual(results, items.map((n) => n * 2));
});

test("inactivity check queries Nextcloud with bounded concurrency", async () => {
  let inFlight = 0;
  let peak = 0;
  const guests = Array.from({ length: 20 }, (_, i) => ({
    id: `g${i}`,
    nextcloud_user_id: `g${i}`,
    last_reviewed_at: null,
    created_at: new Date(),
  }));
  await runInactivity(guests, async () => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 2));
    inFlight--;
    return { lastLogin: Date.now() };
  });
  assert.ok(peak > 1, "lookups should run in parallel");
  assert.ok(peak <= 5, `peak ${peak} exceeded the limit of 5`);
});

test("inactivity check flags a guest who never logged in and was registered long ago", async () => {
  const guests = [
    { id: "old", nextcloud_user_id: "old", last_reviewed_at: null, created_at: new Date(Date.now() - 40 * DAY) },
    { id: "new", nextcloud_user_id: "new", last_reviewed_at: null, created_at: new Date(Date.now() - 2 * DAY) },
  ];
  const { updates, reasons } = await runInactivity(guests, async () => ({ lastLogin: 0 }));

  assert.equal(updates.length, 1);
  assert.equal(updates[0][0], null, "no last_known_login for a never-logged-in guest");
  assert.equal(updates[0][1], "old");
  assert.match(reasons[0], /Never logged in/);
});

test("inactivity check still flags a stale login and ignores a recent one", async () => {
  const guests = [
    { id: "stale", nextcloud_user_id: "stale", last_reviewed_at: null, created_at: new Date(Date.now() - 90 * DAY) },
    { id: "fresh", nextcloud_user_id: "fresh", last_reviewed_at: null, created_at: new Date(Date.now() - 90 * DAY) },
  ];
  const { updates, reasons } = await runInactivity(guests, async (id) => ({
    lastLogin: id === "stale" ? Date.now() - 45 * DAY : Date.now() - DAY,
  }));

  assert.equal(updates.length, 1);
  assert.equal(updates[0][1], "stale");
  assert.ok(updates[0][0] instanceof Date);
  assert.match(reasons[0], /No login for over 30 days/);
});
