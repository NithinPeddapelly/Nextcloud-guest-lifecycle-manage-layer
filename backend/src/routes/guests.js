const express = require("express");
const router = express.Router();
const guestsController = require("../controllers/guestsController");
const { requireAdmin } = require("../middleware/adminAuth");

router.use(requireAdmin);
router.get("/", guestsController.listGuests);
router.get("/owners", guestsController.listOwners);
router.get("/untracked", guestsController.listUntracked);
router.post("/", guestsController.registerGuest);
router.patch("/:id/review", guestsController.reviewGuest);
router.get("/:id/history", guestsController.getGuestHistory);

module.exports = router;
