const crypto = require("node:crypto");

const MIN_TOKEN_LENGTH = 16;

/**
 * Returns a message if ADMIN_TOKEN is missing or too short to accept, else null.
 * A token like this is treated as not configured: every request is refused.
 */
function adminTokenProblem(token = process.env.ADMIN_TOKEN) {
  if (!token) return "ADMIN_TOKEN is not set";
  if (token.length < MIN_TOKEN_LENGTH) {
    return `ADMIN_TOKEN is shorter than ${MIN_TOKEN_LENGTH} characters`;
  }
  return null;
}

function requireAdmin(req, res, next) {
  const token = adminTokenProblem() ? "" : process.env.ADMIN_TOKEN;
  const authorization = req.get("authorization");
  const suppliedToken = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expectedDigest = crypto.createHash("sha256").update(token || "").digest();
  const suppliedDigest = crypto.createHash("sha256").update(suppliedToken).digest();

  if (!token || !crypto.timingSafeEqual(expectedDigest, suppliedDigest)) {
    return res.status(401).json({ error: "Admin authentication required" });
  }

  req.adminUser = "admin";
  next();
}

module.exports = { requireAdmin, adminTokenProblem, MIN_TOKEN_LENGTH };
