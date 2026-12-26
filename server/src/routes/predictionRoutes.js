
const express = require("express");
const router = express.Router();

const { protect } = require("../middlewares/authMiddleware");
const Match = require("../models/Match");
const Ball = require("../models/Ball");
const Prediction = require("../models/Prediction");

// Get the next available over for prediction
const getNextPredictionOver = async (match) => {
  const cycle = match.cycle || 1;
  const innings = match.innings || 1;

  const currentOver = Math.floor(match.legalBalls / 6);

  // Check whether the current over has already started
  const currentOverStarted = await Ball.exists({
    matchId: match.matchId,
    cycle,
    innings,
    over: currentOver
  });

  const targetOver = currentOverStarted
    ? currentOver + 1
    : currentOver;

  return {
    cycle,
    innings,
    over: targetOver
  };
};

// GET /api/predictions/next
// Get next over and user's existing prediction
router.get("/next", protect, async (req, res) => {
  try {
    const match = await Match.findOne({
      matchId: "demo",
      status: "live"
    });

    if (!match) {
      return res.status(404).json({
        message: "No live match found"
      });
    }

    const userId =
      req.user.userId || req.user.id || req.user._id;

    if (!userId) {
      return res.status(401).json({
        message: "User ID missing from token"
      });
    }

    const target = await getNextPredictionOver(match);

    // Check whether the target over has started
    const overAlreadyStarted = await Ball.exists({
      matchId: "demo",
      cycle: target.cycle,
      innings: target.innings,
      over: target.over
    });

    const existingPrediction = await Prediction.findOne({
      matchId: "demo",
      cycle: target.cycle,
      innings: target.innings,
      over: target.over,
      userId
    });

    return res.status(200).json({
      matchId: "demo",
      ...target,
      predictionLocked: Boolean(overAlreadyStarted),
      existingPrediction
    });

  } catch (error) {
    console.error("Get prediction error:", error);

    return res.status(500).json({
      message: "Could not fetch prediction",
      error: error.message
    });
  }
});

// POST /api/predictions
// Submit one prediction per user per over
router.post("/", protect, async (req, res) => {
  try {
    const predictedRuns = Number(req.body.predictedRuns);

    if (
      !Number.isInteger(predictedRuns) ||
      predictedRuns < 0 ||
      predictedRuns > 36
    ) {
      return res.status(400).json({
        message: "Predicted runs must be an integer between 0 and 36"
      });
    }

    const match = await Match.findOne({
      matchId: "demo",
      status: "live"
    });

    if (!match) {
      return res.status(404).json({
        message: "No live match found"
      });
    }

    const userId =
      req.user.userId || req.user.id || req.user._id;

    if (!userId) {
      return res.status(401).json({
        message: "User ID missing from token"
      });
    }

    const target = await getNextPredictionOver(match);

    // Prevent prediction after the target over starts
    const overAlreadyStarted = await Ball.exists({
      matchId: "demo",
      cycle: target.cycle,
      innings: target.innings,
      over: target.over
    });

    if (overAlreadyStarted) {
      return res.status(409).json({
        message: "This over has already started. Prediction is locked."
      });
    }

    const prediction = await Prediction.create({
      matchId: "demo",
      cycle: target.cycle,
      innings: target.innings,
      over: target.over,
      userId,
      predictedRuns
    });

    return res.status(201).json({
      message: "Prediction submitted successfully",
      prediction
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "You have already predicted for this over"
      });
    }

    console.error("Submit prediction error:", error);

    return res.status(500).json({
      message: "Could not submit prediction",
      error: error.message
    });
  }
});




// GET /api/predictions/leaderboard
// Show users ranked by prediction points
router.get("/leaderboard", protect, async (req, res) => {
  try {
    const leaderboard = await Prediction.aggregate([
      {
        $match: {
          status: "scored"
        }
      },
      {
        $group: {
          _id: "$userId",
          totalPoints: {
            $sum: "$points"
          },
          correctPredictions: {
            $sum: {
              $cond: [
                { $eq: ["$points", 10] },
                1,
                0
              ]
            }
          },
          totalPredictions: {
            $sum: 1
          }
        }
      },
      {
        $sort: {
          totalPoints: -1,
          correctPredictions: -1
        }
      },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "user"
        }
      },
      {
        $unwind: "$user"
      },
      {
        $project: {
          _id: 0,
          userId: "$_id",
          name: "$user.name",
          totalPoints: 1,
          correctPredictions: 1,
          totalPredictions: 1
        }
      }
    ]);

    const rankedLeaderboard = leaderboard.map((user, index) => ({
      rank: index + 1,
      ...user
    }));

    return res.status(200).json({
      leaderboard: rankedLeaderboard
    });

  } catch (error) {
    console.error("Leaderboard error:", error);

    return res.status(500).json({
      message: "Could not load leaderboard"
    });
  }
});

router.get("/debug", protect, async (req, res) => {
  try {
    const match = await Match.findOne({ matchId: "demo" }).lean();

    const predictions = await Prediction.find({
      matchId: "demo"
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    res.json({
      currentMatch: match
        ? {
            cycle: match.cycle,
            innings: match.innings,
            legalBalls: match.legalBalls,
            currentOver: Math.floor(match.legalBalls / 6)
          }
        : null,
      predictions: predictions.map(p => ({
        cycle: p.cycle,
        innings: p.innings,
        over: p.over,
        predictedRuns: p.predictedRuns,
        actualRuns: p.actualRuns,
        points: p.points,
        status: p.status,
        createdAt: p.createdAt
      }))
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
