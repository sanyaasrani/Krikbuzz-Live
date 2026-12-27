
const express = require("express");

const Match = require("../models/Match");
const Ball = require("../models/Ball");

const { protect } = require("../middlewares/authMiddleware");

const {
  answerMatchQuestion
} = require("../services/moderationService");

const {
  resetDemoMatch,
  startDemoSimulator,
  stopDemoSimulator
} = require("../services/matchService");

const {
  fetchMatches,
  fetchMatchLiveData
} = require("../services/cricketApiService");
// ============================================
// MATCH ROUTER FACTORY
// ============================================

const createMatchRouter = (io) => {
  const router = express.Router();

  // ============================================
  // REAL CRICKET API ROUTES
  // ============================================

  // GET /api/matches/live
  router.get("/live", async (req, res) => {
    try {
      const data = await fetchMatches("live");
      return res.status(200).json(data);
    } catch (error) {
      console.error("Live cricket API error:", error.message);

      return res.status(502).json({
        message: "Could not fetch live matches",
        error: error.message
      });
    }
  });

  // GET /api/matches/upcoming
  router.get("/upcoming", async (req, res) => {
    try {
      const data = await fetchMatches("upcoming");
      return res.status(200).json(data);
    } catch (error) {
      console.error("Upcoming cricket API error:", error.message);

      return res.status(502).json({
        message: "Could not fetch upcoming matches",
        error: error.message
      });
    }
  });

  // GET /api/matches/recent
  router.get("/recent", async (req, res) => {
    try {
      const data = await fetchMatches("recent");
      return res.status(200).json(data);
    } catch (error) {
      console.error("Recent cricket API error:", error.message);

      return res.status(502).json({
        message: "Could not fetch recent matches",
        error: error.message
      });
    }
  });

  // GET /api/matches/:id/live-data
// Fetch details only for currently live matches.
router.get("/:id/live-data", async (req, res) => {
  try {
    const matchId = String(req.params.id);

    const liveData = await fetchMatches("live");

    const liveMatches = [];

    for (const typeGroup of liveData.typeMatches || []) {
      for (const seriesGroup of typeGroup.seriesMatches || []) {
        const wrapper = seriesGroup.seriesAdWrapper;

        for (const item of wrapper?.matches || []) {
          if (item.matchInfo) {
            liveMatches.push(item);
          }
        }
      }
    }

    const isLive = liveMatches.some(
      (item) => String(item.matchInfo.matchId) === matchId
    );

    if (!isLive) {
      return res.status(403).json({
        message: "Predictions are available only for live matches."
      });
    }

    const data = await fetchMatchLiveData(matchId);

    return res.status(200).json(data);

  } catch (error) {
    console.error("Live match details error:", error.message);

    return res.status(502).json({
      message: "Could not fetch live match details.",
      error: error.message
    });
  }
});

  // ============================================
  // GET /api/matches
  // Get database matches
  // ============================================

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

  // ============================================
  // POST /api/matches/ask
  // Ask AI about demo match data
  // ============================================

  router.post("/ask", protect, async (req, res) => {
  try {
    const question =
      typeof req.body.question === "string"
        ? req.body.question.trim()
        : "";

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

    const selected = req.body.matchData;
    const info = selected?.matchInfo;

    let matchContext;

    if (info?.matchId) {
      matchContext = {
        matchId: String(info.matchId),
        series: info.seriesName,
        description: info.matchDesc,
        format: info.matchFormat || info.matchType,
        team1: info.team1?.teamName,
        team2: info.team2?.teamName,
        status: info.state,
        statusTitle: info.stateTitle,
        matchStatus: info.status,
        venue: info.venueInfo?.ground,
        city: info.venueInfo?.city,
        startDate: info.startDate,
        result: info.status,
        score: selected.matchScore || null
      };
    } else {
      // Backward compatibility for the demo match.
      const match = await Match.findOne({
        matchId: "demo"
      }).lean();

      if (!match) {
        return res.status(404).json({
          message: "Select a match first."
        });
      }

      const recentBalls = await Ball.find({
        matchId: "demo",
        cycle: match.cycle || 1,
        innings: match.innings
      })
        .sort({ seq: -1 })
        .limit(18)
        .lean();

      matchContext = {
        match: match.title,
        teamA: match.teamA,
        teamB: match.teamB,
        status: match.status,
        currentScore: {
          runs: match.runs,
          wickets: match.wickets,
          legalBalls: match.legalBalls
        },
        target: match.target,
        result: match.result,
        recentDeliveries: recentBalls.reverse()
      };
    }

    const answer = await answerMatchQuestion(
      question,
      matchContext
    );

    return res.status(200).json({
      question,
      answer,
      matchId: matchContext.matchId || "demo"
    });

  } catch (error) {
    console.error("Ask Match AI error:", error);

    return res.status(500).json({
      message: "Could not generate match answer.",
      error: error.message
    });
  }
});

  // ============================================
  // GET /api/matches/:id/scorecard
  // Complete batting and bowling scorecard
  // ============================================

  router.get("/:id/scorecard", async (req, res) => {
    try {
      const matchId = req.params.id;

      const match = await Match.findOne({
        matchId
      }).lean();

      if (!match) {
        return res.status(404).json({
          message: "Match not found"
        });
      }

      const cycle = Number(
        req.query.cycle || match.cycle || 1
      );

      const balls = await Ball.find({
        matchId,
        cycle
      })
        .sort({ innings: 1, seq: 1 })
        .lean();

      const innings = [1, 2].map((inningsNumber) => {
        const inningsBalls = balls.filter(
          (ball) => ball.innings === inningsNumber
        );

        if (!inningsBalls.length) {
          const saved = match.inningsScores?.find(
            (score) => score.innings === inningsNumber
          );

          const savedLegalBalls = saved?.legalBalls || 0;

          return {
            innings: inningsNumber,
            battingTeam:
              saved?.battingTeam ||
              (inningsNumber === 1 ? match.teamA : match.teamB),
            runs: saved?.runs || 0,
            wickets: saved?.wickets || 0,
            legalBalls: savedLegalBalls,
            overs: `${Math.floor(savedLegalBalls / 6)}.${savedLegalBalls % 6}`,
            batting: [],
            bowling: [],
            extras: {
              total: 0,
              wides: 0,
              noBalls: 0,
              byes: 0,
              legByes: 0
            }
          };
        }

        const battingTeam =
          inningsNumber === 1 ? match.teamA : match.teamB;

        const bowlingTeam =
          inningsNumber === 1 ? match.teamB : match.teamA;

        const battingMap = new Map();
        const bowlingMap = new Map();

        const extras = {
          total: 0,
          wides: 0,
          noBalls: 0,
          byes: 0,
          legByes: 0
        };

        let totalRuns = 0;
        let totalWickets = 0;
        let legalBalls = 0;

        for (const ball of inningsBalls) {
          const batterName = ball.batsman || "Unknown";
          const bowlerName = ball.bowler || "Unknown";

          totalRuns += ball.totalRuns || 0;

          if (ball.isWicket) {
            totalWickets += 1;
          }

          if (ball.isLegal !== false) {
            legalBalls += 1;
          }

          if (!battingMap.has(batterName)) {
            battingMap.set(batterName, {
              player: batterName,
              runs: 0,
              balls: 0,
              fours: 0,
              sixes: 0,
              out: false,
              dismissal: ""
            });
          }

          if (!bowlingMap.has(bowlerName)) {
            bowlingMap.set(bowlerName, {
              player: bowlerName,
              legalBalls: 0,
              runs: 0,
              wickets: 0,
              wides: 0,
              noBalls: 0
            });
          }

          const batter = battingMap.get(batterName);
          const bowler = bowlingMap.get(bowlerName);

          batter.runs += ball.runs || 0;

          // A wide does not count as a ball faced.
          if (ball.extraType !== "wide") {
            batter.balls += 1;
          }

          if (ball.runs === 4) batter.fours += 1;
          if (ball.runs === 6) batter.sixes += 1;

          if (ball.isLegal !== false) {
            bowler.legalBalls += 1;
          }

          // Byes and leg-byes are not charged to the bowler.
          const bowlerRuns =
            ball.extraType === "bye" ||
            ball.extraType === "leg-bye"
              ? 0
              : ball.totalRuns || 0;

          bowler.runs += bowlerRuns;

          if (ball.extraType === "wide") {
            extras.wides += ball.extras || 0;
            bowler.wides += ball.extras || 0;
          }

          if (ball.extraType === "no-ball") {
            extras.noBalls += ball.extras || 0;
            bowler.noBalls += ball.extras || 0;
          }

          if (ball.extraType === "bye") {
            extras.byes += ball.extras || 0;
          }

          if (ball.extraType === "leg-bye") {
            extras.legByes += ball.extras || 0;
          }

          if (ball.isWicket) {
            const dismissal = ball.wicketType || "out";

            batter.out = true;
            batter.dismissal = dismissal;

            if (dismissal !== "run out") {
              bowler.wickets += 1;
            }
          }
        }

        extras.total =
          extras.wides +
          extras.noBalls +
          extras.byes +
          extras.legByes;

        const batting = Array.from(
          battingMap.values()
        ).map((player) => ({
          ...player,
          strikeRate: player.balls
            ? Number(
                ((player.runs / player.balls) * 100).toFixed(2)
              )
            : 0
        }));

        const bowling = Array.from(
          bowlingMap.values()
        ).map((player) => ({
          ...player,
          overs: `${Math.floor(player.legalBalls / 6)}.${player.legalBalls % 6}`,
          economy: player.legalBalls
            ? Number(
                (
                  player.runs /
                  (player.legalBalls / 6)
                ).toFixed(2)
              )
            : 0
        }));

        return {
          innings: inningsNumber,
          battingTeam,
          bowlingTeam,
          runs: totalRuns,
          wickets: totalWickets,
          legalBalls,
          overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
          batting,
          bowling,
          extras
        };
      });

      return res.status(200).json({
        matchId,
        title: match.title,
        status: match.status,
        cycle,
        target: match.target,
        result: match.result,
        innings
      });
    } catch (error) {
      console.error("Scorecard error:", error);

      return res.status(500).json({
        message: "Could not generate scorecard"
      });
    }
  });

  // ============================================
  // POST /api/matches/:id/reset
  // Reset demo match
  // ============================================

  router.post("/:id/reset", protect, async (req, res) => {
    try {
      if (req.params.id !== "demo") {
        return res.status(400).json({
          message: "Only the demo match can be reset."
        });
      }

      stopDemoSimulator();

      const match = await resetDemoMatch();

      // Restart simulator with Socket.IO instance.
      await startDemoSimulator(io);

      return res.status(200).json({
        message: "New match started successfully!",
        match
      });
    } catch (error) {
      console.error("Reset match error:", error);

      return res.status(500).json({
        message: "Could not reset match",
        error: error.message
      });
    }
  });

  // ============================================
  // GET /api/matches/:id/balls
  // Get balls from current match cycle only
  // ============================================

  router.get("/:id/balls", async (req, res) => {
    try {
      const since = Number(req.query.since || 0);

      if (!Number.isFinite(since) || since < 0) {
        return res.status(400).json({
          message: "Invalid sequence number"
        });
      }

      const match = await Match.findOne({
        matchId: req.params.id
      }).lean();

      if (!match) {
        return res.status(404).json({
          message: "Match not found"
        });
      }

      const currentCycle = Number(match.cycle || 1);

      const balls = await Ball.find({
        matchId: req.params.id,
        cycle: currentCycle,
        seq: { $gt: since }
      })
        .sort({ seq: 1 })
        .limit(500)
        .lean();

      return res.status(200).json({
        balls,
        match,
        cycle: currentCycle
      });
    } catch (error) {
      console.error("Load match balls error:", error);

      return res.status(500).json({
        message: "Could not load match data"
      });
    }
  });

  return router;
};

module.exports = createMatchRouter;
