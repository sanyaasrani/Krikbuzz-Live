
const express = require("express");
const router = express.Router();

const { protect } = require("../middlewares/authMiddleware");
const chatRateLimiter = require("../middlewares/chatRateLimiter");

const Chat = require("../models/chat");
const { moderateMessage } = require("../services/moderationService");

const { broadcastChatMessage } = require("../services/socketService");

// GET /api/chat
router.get("/", protect, async (req, res) => {
  try {
    const matchId = String(req.query.matchId || "");

    if (!matchId) {
      return res.status(400).json({
        message: "Match ID is required",
      });
    }

    const messages = await Chat.find({
      matchId,
      status: "visible",
    })
      .populate("userId", "name")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.status(200).json({
      messages: messages.reverse(),
    });
  } catch (error) {
    console.error("Fetch chat error:", error);

    return res.status(500).json({
      message: "Could not fetch chat messages",
    });
  }
});

// POST /api/chat
router.post(
  "/",
  protect,

  // 1. Validate message
  (req, res, next) => {
    const message =
      typeof req.body.message === "string"
        ? req.body.message.trim()
        : "";

    if (!message) {
      return res.status(400).json({
        message: "Message cannot be empty",
      });
    }

    if (message.length > 500) {
      return res.status(400).json({
        message: "Message cannot exceed 500 characters",
      });
    }

    req.chatMessage = message;
    next();
  },

  // 2. Rate limiter
  chatRateLimiter,

  // 3. AI moderation
  async (req, res) => {
    try {
      console.log("Chat request received.");

      const matchId = String(req.body.matchId || "");

if (!matchId) {
  return res.status(400).json({
    message: "Match ID is required",
  });
}

      const userId =
        req.user.userId || req.user.id || req.user._id;

      let moderation;

      try {
        console.log("Starting Gemini moderation...");
        moderation = await moderateMessage(req.chatMessage);
        console.log("Moderation result:", moderation);
      } catch (aiError) {
        console.error("AI moderation error:", aiError.message);

        return res.status(503).json({
          message:
            "Chat moderation is temporarily unavailable. Please try again.",
        });
      }

      // 4. Reject blocked message
      if (!moderation.allowed) {
        console.log("Message blocked. Returning 422.");

        return res.status(422).json({
          message: "Your message was blocked by AI moderation.",
          reason: moderation.reason,
        });
      }

      // 5. Save approved message
      const chatMessage = await Chat.create({
        matchId,
        userId,
        message: req.chatMessage,
        status: "visible",
      });

      const savedMessage = await Chat.findById(chatMessage._id)
        .populate("userId", "name");

        // Broadcast approved message to all fans in the match room
        broadcastChatMessage(matchId, savedMessage);

      return res.status(201).json({
        message: "Chat message sent successfully",
        chat: savedMessage,
      });
    } catch (error) {
      console.error("Send chat error:", error);

      return res.status(500).json({
        message: "Could not send chat message",
      });
    }
  }
);

module.exports = router;
