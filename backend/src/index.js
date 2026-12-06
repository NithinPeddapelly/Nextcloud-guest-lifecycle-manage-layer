require("dotenv").config();
const express = require("express");
const cors = require("cors");

const { pool } = require("./config/db");
const guestsRouter = require("./routes/guests");
const { startScheduledJobs } = require("./jobs");
const { adminTokenProblem } = require("./middleware/adminAuth");

const app = express();

// CORS_ORIGIN: comma-separated allowed origins. Unset = no cross-origin access.
const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins.length ? allowedOrigins : false }));
app.use(express.json());

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  } catch (err) {
    console.error("[health] database check failed:", err);
    res.status(503).json({ status: "unavailable" });
  }
});
app.use("/api/guests", guestsRouter);

const tokenProblem = adminTokenProblem();
if (tokenProblem) {
  console.warn(`[auth] ${tokenProblem}: all /api/guests requests will be refused with 401.`);
}

const PORT = process.env.PORT || 4000;
let stopJobs = () => {};
const server = app.listen(PORT, () => {
  console.log(`Guest Lifecycle backend listening on port ${PORT}`);
  stopJobs = startScheduledJobs();
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);
  const forceTimer = setTimeout(() => {
    console.error("Shutdown timed out, forcing exit");
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  stopJobs();
  server.close(async () => {
    try {
      await pool.end();
      process.exit(0);
    } catch (err) {
      console.error("Error closing pool:", err);
      process.exit(1);
    }
  });
  server.closeIdleConnections?.();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
