
const express = require("express");
const router = express.Router();

const { protect } = require("../middlewares/authMiddleware");
const Match = require("../models/Match");
const Ball = require("../models/Ball");
const Prediction = require("../models/Prediction");

const {
  fetchMatches,
  fetchMatchLiveData
} = require("../services/cricketApiService");

const liveMatchCache = new Map();

// Check whether selected Cricbuzz match is live
// Find live match from Cricbuzz OR SportScore
async function getLiveMatchDetails(matchId) {
  const cached = liveMatchCache.get(matchId);

  if (cached && Date.now() - cached.timestamp < 60 * 1000) {
    return cached.data;
  }

  const liveData = await fetchMatches("live");

  const matches = (liveData.typeMatches || []).flatMap(type =>
    (type.seriesMatches || []).flatMap(series =>
      series.seriesAdWrapper?.matches || []
    )
  );

  const selectedMatch = matches.find(item => {
    const info = item.matchInfo || {};

    return (
      String(info.matchId) === String(matchId) ||
      String(info.secondarySlug) === String(matchId)
    );
  });

  if (!selectedMatch) {
    return null;
  }

  const info = selectedMatch.matchInfo || {};

  const state = String(info.state || "").toLowerCase();
  const status = String(info.status || "").toLowerCase();

  const isLive =
    state === "live" ||
    state === "in progress" ||
    status === "live";

  if (!isLive) {
    return null;
  }

  // Pass match information so the service can use SportScore fallback.
  const details = await fetchMatchLiveData(
    info.secondarySlug || matchId,
    info
  );

  liveMatchCache.set(matchId, {
    timestamp: Date.now(),
    data: details
  });

  return details;
}

// Extract current innings from Cricbuzz or SportScore response
function extractCurrentInnings(liveDetails) {
  const mini = liveDetails?.miniScorecard;

  if (!mini) return null;

  // SportScore response
  if (
    liveDetails.source === "sportscore" ||
    mini.scorecard?.innings
  ) {
    const inningsList = mini.scorecard?.innings || [];

    if (!inningsList.length) return null;

    const current = inningsList[inningsList.length - 1];

    const battingPlayers = current.batting || [];

    const wickets =
      Number(current.batting_wickets) ||
      battingPlayers.filter(player => player.out).length;

    const balls = Number(current.batting_balls || 0);

    return {
      innings: Number(current.inning),
      runs: Number(current.batting_runs || 0),
      wickets,
      balls,
      overs: `${Math.floor(balls / 6)}.${balls % 6}`,
      source: "sportscore"
    };
  }

  // Cricbuzz response
  const inningsScores =
    mini.inningsScores?.inningsScore || [];

  if (!inningsScores.length) return null;

  const current = inningsScores[inningsScores.length - 1];

  return {
    innings: Number(current.inningsid),
    runs: Number(current.runs || 0),
    wickets: Number(current.wickets || 0),
    balls: Number(current.balls || 0),
    overs: current.overs,
    source: "cricbuzz"
  };
}

// Get next available over for demo match
const getNextPredictionOver = async (match) => {
  const cycle = match.cycle || 1;
  const innings = match.innings || 1;

  const currentOver = Math.floor(match.legalBalls / 6);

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
// GET /api/predictions/next
router.get("/next", protect, async (req, res) => {
  try {
    const matchId = String(req.query.matchId || "");

    if (!matchId) {
      return res.status(400).json({
        message: "Match ID is required"
      });
    }

    const userId =
      req.user.userId || req.user.id || req.user._id;

    if (!userId) {
      return res.status(401).json({
        message: "User ID missing from token"
      });
    }

    // DEMO MATCH
    if (matchId === "demo") {
      const match = await Match.findOne({
        matchId: "demo",
        status: "live"
      });

      if (!match) {
        return res.status(404).json({
          message: "No live demo match found"
        });
      }

      const target = await getNextPredictionOver(match);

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
    }

    // REAL CRICBUZZ / SPORTSCORE MATCH
    const liveDetails = await getLiveMatchDetails(matchId);

    if (!liveDetails) {
      return res.status(403).json({
        message: "Predictions are available only for live matches."
      });
    }

    const current = extractCurrentInnings(liveDetails);

    if (!current) {
      return res.status(502).json({
        message: "Current innings information is unavailable."
      });
    }

    const existingPrediction = await Prediction.findOne({
      matchId,
      userId,
      innings: current.innings
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      matchId,
      innings: current.innings,
      currentScore: current.runs,
      wickets: current.wickets,
      overs: current.overs,
      balls: current.balls,
      source: current.source,
      predictionLocked: false,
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
router.post("/", protect, async (req, res) => {
  try {
    const matchId = String(req.body.matchId || "");
    const predictedRuns = Number(req.body.predictedRuns);

    if (!matchId) {
      return res.status(400).json({
        message: "Match ID is required"
      });
    }

    if (
      !Number.isInteger(predictedRuns) ||
      predictedRuns < 0 ||
      predictedRuns > 36
    ) {
      return res.status(400).json({
        message: "Predicted runs must be an integer between 0 and 36"
      });
    }

    const userId =
      req.user.userId || req.user.id || req.user._id;

    if (!userId) {
      return res.status(401).json({
        message: "User ID missing from token"
      });
    }

    // DEMO MATCH
    if (matchId === "demo") {
      const match = await Match.findOne({
        matchId: "demo",
        status: "live"
      });

      if (!match) {
        return res.status(404).json({
          message: "No live demo match found"
        });
      }

      const target = await getNextPredictionOver(match);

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
    }

    // REAL CRICBUZZ MATCH
    // REAL CRICBUZZ / SPORTSCORE MATCH
const liveDetails = await getLiveMatchDetails(matchId);

if (!liveDetails) {
  return res.status(403).json({
    message: "Predictions are available only for live matches."
  });
}

const current = extractCurrentInnings(liveDetails);

if (!current) {
  return res.status(502).json({
    message: "Current innings information is unavailable."
  });
}

const innings = current.innings;
const currentOver = Math.floor(Number(current.balls || 0) / 6);

if (!innings || !Number.isFinite(currentOver)) {
  return res.status(502).json({
    message: "Could not determine current innings and over."
  });
}

const existingPrediction = await Prediction.findOne({
  matchId,
  innings,
  over: currentOver,
  userId
});

if (existingPrediction) {
  return res.status(409).json({
    message: "You have already predicted for this over."
  });
}

const prediction = await Prediction.create({
  matchId,
  cycle: 1,
  innings,
  over: currentOver,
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
router.get("/leaderboard", protect, async (req, res) => {
  try {
    const matchId = req.query.matchId
      ? String(req.query.matchId)
      : null;

    const matchFilter = {
      status: "scored"
    };

    if (matchId) {
      matchFilter.matchId = matchId;
    }

    const leaderboard = await Prediction.aggregate([
      {
        $match: matchFilter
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

// GET /api/predictions/debug
router.get("/debug", protect, async (req, res) => {
  try {
    const match = await Match.findOne({
      matchId: "demo"
    }).lean();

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
    res.status(500).json({
      message: error.message
    });
  }
});

module.exports = router;
