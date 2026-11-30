const { checkInactivity } = require("./inactivityCheck");
const { checkExpiry } = require("./expiryCheck");

const INTERVAL_MS = 3_600_000;

/**
 * Wraps a job so a slow run is never overlapped by the next tick.
 */
function guardedRunner(name, job) {
  let running = false;
  return async () => {
    if (running) {
      console.warn(`[jobs] ${name} still running, skipping this tick`);
      return;
    }
    running = true;
    console.log(`[jobs] Running ${name}...`);
    try {
      await job();
    } catch (error) {
      console.error(`[jobs] ${name} failed:`, error);
    } finally {
      running = false;
    }
  };
}

/**
 * Runs the inactivity and expiry checks on a schedule. Every hour is a
 * reasonable default for a demo; tighten or loosen via INTERVAL_MS above.
 * Returns a function that stops both timers.
 */
function startScheduledJobs() {
  const inactivityTimer = setInterval(guardedRunner("inactivity check", checkInactivity), INTERVAL_MS);
  const expiryTimer = setInterval(guardedRunner("expiry check", checkExpiry), INTERVAL_MS);

  console.log("[jobs] Scheduled jobs registered (hourly).");

  return () => {
    clearInterval(inactivityTimer);
    clearInterval(expiryTimer);
  };
}

module.exports = { startScheduledJobs, guardedRunner };
