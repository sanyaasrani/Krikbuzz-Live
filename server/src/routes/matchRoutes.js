
const express = require("express");
const router = express.Router();

const Match = require("../models/Match");
const Ball = require("../models/Ball");

const { protect } = require("../middlewares/authMiddleware");

const {
  answerMatchQuestion
} = require("../services/moderationService");

// GET /api/matches
// Get all matches
router.get("/", async (req, res) => {
  try {
    const matches = await Match.find().sort({
      updatedAt: -1
    });

    return res.status(200).json(matches);

  } catch (error) {
    console.error("Fetch matches error:", error);

    return res.status(500).json({
      message: "Could not fetch matches"
    });
  }
});

// POST /api/matches/ask
// Ask AI about actual match data
router.post("/ask", protect, async (req, res) => {
  console.log("ASK MATCH AI ROUTE HIT");

  try {
    const question =
      typeof req.body.question === "string"
        ? req.body.question.trim()
        : "";

    // Validate question
    if (!question) {
      return res.status(400).json({
        message: "Please enter a question."
      });
    }

    if (question.length > 300) {
      return res.status(400).json({
        message: "Question cannot exceed 300 characters."
      });
    }

    console.log("Question received:", question);

    // Get current match
    const match = await Match.findOne({
      matchId: "demo"
    }).lean();

    if (!match) {
      return res.status(404).json({
        message: "Match not found."
      });
    }

    const cycle = match.cycle || 1;

    // Get innings-wise statistics
    const inningsStats = await Ball.aggregate([
      {
        $match: {
          matchId: "demo",
          cycle
        }
      },
      {
        $group: {
          _id: "$innings",

          totalRuns: {
            $sum: "$totalRuns"
          },

          wickets: {
            $sum: {
              $cond: ["$isWicket", 1, 0]
            }
          },

          legalBalls: {
            $sum: {
              $cond: ["$isLegal", 1, 0]
            }
          }
        }
      },
      {
        $sort: {
          _id: 1
        }
      }
    ]);

    // Get recent deliveries
    const recentBalls = await Ball.find({
      matchId: "demo",
      cycle,
      innings: match.innings
    })
      .sort({ seq: -1 })
      .limit(18)
      .select(
        "over ball runs extras extraType totalRuns isWicket wicketType commentary"
      )
      .lean();

    recentBalls.reverse();

    // Prepare actual match context
    const matchContext = {
      match: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      status: match.status,
      cycle: cycle,

      currentInnings: match.innings,

      currentScore: {
        runs: match.runs,
        wickets: match.wickets,
        legalBalls: match.legalBalls
      },

      inningsStats,
      recentDeliveries: recentBalls
    };

    console.log("Match data prepared.");
    console.log("Sending question to Gemini...");

    // Generate AI answer
    const answer = await answerMatchQuestion(
      question,
      matchContext
    );

    console.log("Gemini answer received successfully.");

    return res.status(200).json({
      question,
      answer,
      matchId: "demo"
    });

  } catch (error) {
    console.error("Ask Match AI error:", error);
    console.error("Error message:", error.message);

    return res.status(500).json({
      message: "Could not generate match answer. Please try again.",
      error: error.message
    });
  }
});

// GET /api/matches/:id/balls
// Get balls after a sequence number
router.get("/:id/balls", async (req, res) => {
  try {
    const since = Number(req.query.since || 0);

    if (!Number.isSafeInteger(since) || since < 0) {
      return res.status(400).json({
        message: "Invalid sequence number"
      });
    }

    const balls = await Ball.find({
      matchId: req.params.id,
      seq: {
        $gt: since
      }
    })
      .sort({ seq: 1 })
      .limit(500);

    return res.status(200).json({
      balls
    });

  } catch (error) {
    console.error("Fetch balls error:", error);

    return res.status(500).json({
      message: "Could not fetch balls"
    });
  }
});

module.exports = router;