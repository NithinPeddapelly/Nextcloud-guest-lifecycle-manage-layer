const { pool } = require("../config/db");
const nextcloud = require("../services/nextcloud");
const { mapWithConcurrency } = require("../util/concurrency");

const THRESHOLD_DAYS = Number(process.env.INACTIVITY_THRESHOLD_DAYS || 30);
const NEXTCLOUD_CONCURRENCY = 5;

/**
 * Flags guests for review if their Nextcloud lastLogin is older than the
 * configured threshold. A guest who never logged in is judged by how long
 * ago they were registered. This is LOGIN recency, not file-activity
 * recency — see docs/setup-log.md for why that distinction matters.
 */
async function checkInactivity() {
  const { rows: guests } = await pool.query(
    "SELECT * FROM guests WHERE status = 'active'"
  );

  const cutoff = Date.now() - THRESHOLD_DAYS * 24 * 60 * 60 * 1000;
  const reviewWindowStart = new Date(cutoff);

  await mapWithConcurrency(guests, NEXTCLOUD_CONCURRENCY, async (guest) => {
    try {
      if (guest.last_reviewed_at && new Date(guest.last_reviewed_at) >= reviewWindowStart) return;

      const live = await nextcloud.getUser(guest.nextcloud_user_id);
      const lastLoginMs = Number(live?.lastLogin || 0);

      let reason;
      if (lastLoginMs > 0) {
        if (lastLoginMs >= cutoff) return;
        reason = `No login for over ${THRESHOLD_DAYS} days`;
      } else {
        const createdMs = new Date(guest.created_at).getTime();
        if (!(createdMs < cutoff)) return;
        reason = `Never logged in; registered over ${THRESHOLD_DAYS} days ago`;
      }

      let client;
      try {
        client = await pool.connect();
        await client.query("BEGIN");
        const { rows } = await client.query(
          `UPDATE guests
           SET status = 'review', last_known_login = $1
           WHERE id = $2 AND status = 'active'
             AND (last_reviewed_at IS NULL OR last_reviewed_at < $3)
           RETURNING id`,
          [lastLoginMs > 0 ? new Date(lastLoginMs) : null, guest.id, reviewWindowStart]
        );
        if (rows.length > 0) {
          await client.query(
            `INSERT INTO lifecycle_history (guest_id, action, performed_by, reason)
             VALUES ($1, 'flagged_for_review', 'system', $2)`,
            [guest.id, reason]
          );
        }
        await client.query("COMMIT");
      } catch (err) {
        if (client) await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client?.release();
      }
    } catch (err) {
      console.error(`[jobs] Inactivity check failed for guest ${guest.id}:`, err.message);
    }
  });
}

module.exports = { checkInactivity };
