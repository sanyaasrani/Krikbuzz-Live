
const express = require("express");
const router = express.Router();

const {
  signup,
  login
} = require("../controllers/authController");

const {
  protect
} = require("../middlewares/authMiddleware");

router.post("/signup", signup);
router.post("/login", login);

// Protected route
router.get("/me", protect, (req, res) => {
  res.status(200).json({
    message: "Authentication successful",
    user: req.user
  });
});

module.exports = router;
