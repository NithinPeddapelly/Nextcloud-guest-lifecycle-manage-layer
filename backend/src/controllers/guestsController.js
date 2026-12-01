const { pool } = require("../config/db");
const nextcloud = require("../services/nextcloud");
const { mapWithConcurrency } = require("../util/concurrency");

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isValidDate(value) {
  return typeof value === "string" && value.trim() !== "" && !Number.isNaN(Date.parse(value));
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const NEXTCLOUD_CONCURRENCY = 5;

function parseNonNegativeInt(value, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/**
 * GET /api/guests?limit=50&offset=0
 * Combines our own lifecycle state with live data from Nextcloud
 * (display name, email, lastLogin) for every tracked guest.
 */
async function listGuests(req, res) {
  const limit = parseNonNegativeInt(req.query.limit, DEFAULT_PAGE_SIZE);
  const offset = parseNonNegativeInt(req.query.offset, 0);
  if (limit === null || limit < 1 || limit > MAX_PAGE_SIZE || offset === null) {
    return res
      .status(400)
      .json({ error: `limit must be 1-${MAX_PAGE_SIZE} and offset must be >= 0` });
  }

  try {
    const { rows } = await pool.query(
      "SELECT * FROM guests ORDER BY created_at DESC, id LIMIT $1 OFFSET $2",
      [limit, offset]
    );

    const enriched = await mapWithConcurrency(
      rows,
      NEXTCLOUD_CONCURRENCY,
      async (guest) => {
        try {
          const live = await nextcloud.getUser(guest.nextcloud_user_id);
          return {
            ...guest,
            live_last_login: live?.lastLogin ? new Date(Number(live.lastLogin)) : null,
            live_email: live?.email,
            live_display_name: live?.displayname,
          };
        } catch (err) {
          // Guest may have been deleted in Nextcloud directly — surface the
          // DB record anyway, flagged, rather than dropping it silently.
          return { ...guest, nextcloud_lookup_failed: true };
        }
      }
    );

    res.json(enriched);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to list guests" });
  }
}

/**
 * GET /api/guests/owners
 * Internal Nextcloud users that can be picked as a guest's owner.
 */
async function listOwners(req, res) {
  try {
    res.json(await nextcloud.listInternalUsers());
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Could not load owners from Nextcloud" });
  }
}

/**
 * GET /api/guests/untracked
 * Guests that exist in Nextcloud but are not registered for lifecycle tracking yet.
 */
async function listUntracked(req, res) {
  try {
    const [accounts, { rows }] = await Promise.all([
      nextcloud.listGuestAccounts(),
      pool.query("SELECT nextcloud_user_id FROM guests"),
    ]);
    const tracked = new Set(rows.map((r) => r.nextcloud_user_id));
    res.json(accounts.filter((a) => !tracked.has(a.id)));
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Could not load guests from Nextcloud" });
  }
}

/**
 * POST /api/guests
 * Registers lifecycle tracking for a guest that already exists in Nextcloud.
 * This does NOT create the Nextcloud guest account itself — that still
 * happens via the Share dialog in Nextcloud, as confirmed in setup-log.md.
 */
async function registerGuest(req, res) {
  const { nextcloud_user_id, email, display_name, owner, purpose, expires_at } = req.body;

  if (!nextcloud_user_id || !email || !owner) {
    return res.status(400).json({ error: "nextcloud_user_id, email, and owner are required" });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");

    const { rows } = await client.query(
      `INSERT INTO guests (nextcloud_user_id, email, display_name, owner, purpose, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [nextcloud_user_id, email, display_name || null, owner, purpose || null, expires_at || null]
    );

    await client.query(
      `INSERT INTO lifecycle_history (guest_id, action, performed_by, reason)
       VALUES ($1, 'created', $2, $3)`,
      [rows[0].id, req.adminUser, purpose || null]
    );

    await client.query("COMMIT");
    res.status(201).json(rows[0]);
  } catch (err) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    if (err.code === "23505") {
      return res.status(409).json({ error: "Guest already registered" });
    }
    console.error(err);
    res.status(500).json({ error: "Failed to register guest" });
  } finally {
    client?.release();
  }
}

/**
 * PATCH /api/guests/:id/review
 * Records a review decision: renew, revoke, or keep as-is. Revoke also
 * disables the guest's Nextcloud account; retrying a failed revoke is safe
 * because disable is idempotent.
 */
async function reviewGuest(req, res) {
  const { id } = req.params;
  const { decision, reason, new_expires_at } = req.body;

  if (!isValidUuid(id)) {
    return res.status(400).json({ error: "id must be a valid UUID" });
  }

  const validDecisions = { renew: "active", revoke: "revoked", keep: "active" };
  if (!validDecisions[decision]) {
    return res.status(400).json({ error: "decision must be one of: renew, revoke, keep" });
  }

  if (decision === "renew" && !isValidDate(new_expires_at)) {
    return res.status(400).json({ error: "new_expires_at must be a valid date" });
  }

  // A revoke must reach Nextcloud first. If the account cannot be disabled
  // there, nothing is written here, so the dashboard never shows a guest as
  // revoked while they can still log in.
  if (decision === "revoke") {
    let nextcloudUserId;
    try {
      const { rows } = await pool.query("SELECT nextcloud_user_id FROM guests WHERE id = $1", [id]);
      if (rows.length === 0) {
        return res.status(404).json({ error: "Guest not found" });
      }
      nextcloudUserId = rows[0].nextcloud_user_id;
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: "Failed to review guest" });
    }

    try {
      await nextcloud.disableUser(nextcloudUserId);
    } catch (err) {
      console.error(`[revoke] Nextcloud disable failed for guest ${id}:`, err.message);
      return res
        .status(502)
        .json({ error: "Could not disable the guest in Nextcloud, so the guest was not revoked" });
    }
  }

  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");

    const { rows } = await client.query(
      `UPDATE guests
       SET status = $1,
           expires_at = COALESCE($2, expires_at),
           last_reviewed_at = now()
       WHERE id = $3
       RETURNING *`,
      [validDecisions[decision], decision === "renew" ? new_expires_at : null, id]
    );

    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Guest not found" });
    }

    await client.query(
      `INSERT INTO lifecycle_history (guest_id, action, performed_by, reason)
       VALUES ($1, $2, $3, $4)`,
      [id, decision, req.adminUser, reason || null]
    );

    await client.query("COMMIT");
    res.json(rows[0]);
  } catch (err) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Failed to review guest" });
  } finally {
    client?.release();
  }
}

/**
 * GET /api/guests/:id/history
 */
async function getGuestHistory(req, res) {
  const { id } = req.params;
  if (!isValidUuid(id)) {
    return res.status(400).json({ error: "id must be a valid UUID" });
  }

  try {
    const { rows } = await pool.query(
      "SELECT * FROM lifecycle_history WHERE guest_id = $1 ORDER BY occurred_at DESC",
      [id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch guest history" });
  }
}

module.exports = { listGuests, listOwners, listUntracked, registerGuest, reviewGuest, getGuestHistory };
