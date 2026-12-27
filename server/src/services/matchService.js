
const Match = require("../models/Match");
const Ball = require("../models/Ball");
const Prediction = require("../models/Prediction");
const { broadcastBall } = require("./websocketService");

const MATCH_ID = "demo";
const MAX_OVERS = 20;
const BALLS_PER_OVER = 6;

const squads = {
  India: {
    batters: [
      "Rohit Sharma", "Shubman Gill", "Virat Kohli",
      "Shreyas Iyer", "KL Rahul", "Hardik Pandya",
      "Ravindra Jadeja", "Axar Patel", "Kuldeep Yadav",
      "Jasprit Bumrah", "Mohammed Siraj"
    ],
    bowlers: [
      "Jasprit Bumrah", "Mohammed Siraj",
      "Hardik Pandya", "Kuldeep Yadav", "Ravindra Jadeja"
    ]
  },

  Australia: {
    batters: [
      "Travis Head", "David Warner", "Steve Smith",
      "Marnus Labuschagne", "Glenn Maxwell",
      "Marcus Stoinis", "Alex Carey", "Pat Cummins",
      "Mitchell Starc", "Adam Zampa", "Josh Hazlewood"
    ],
    bowlers: [
      "Pat Cummins", "Mitchell Starc",
      "Josh Hazlewood", "Adam Zampa", "Glenn Maxwell"
    ]
  }
};

const randomFrom = (items) =>
  items[Math.floor(Math.random() * items.length)];

const freshMatchState = (match) => {
  match.cycle = (match.cycle || 1) + 1;
  match.status = "live";
  match.innings = 1;
  match.runs = 0;
  match.wickets = 0;
  match.legalBalls = 0;
  match.totalBalls = 0;
  match.inningsScores = [];
  match.target = null;
  match.result = "";
  match.striker = null;
  match.nonStriker = null;
  match.nextBatterIndex = 2;
  match.currentBowler = null;
  return match;
};

const calculatePredictionPoints = (predicted, actual) => {
  const difference = Math.abs(predicted - actual);
  if (difference === 0) return 10;
  if (difference === 1) return 7;
  if (difference === 2) return 5;
  if (difference === 3) return 3;
  if (difference === 4) return 1;
  return 0;
};

const scorePredictions = async (matchId, cycle, innings, over) => {
  const balls = await Ball.find({
    matchId,
    cycle,
    innings,
    over
  }).lean();

  const actualRuns = balls.reduce(
    (sum, ball) => sum + (ball.totalRuns || 0),
    0
  );

  const predictions = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: "pending"
  });

  for (const prediction of predictions) {
    prediction.actualRuns = actualRuns;
    prediction.points = calculatePredictionPoints(
      prediction.predictedRuns,
      actualRuns
    );
    prediction.status = "scored";
    await prediction.save();
  }
};

const initializeDemoMatch = async () => {
  let match = await Match.findOne({ matchId: MATCH_ID });

  if (!match) {
    match = await Match.create({
      matchId: MATCH_ID,
      title: "India vs Australia",
      teamA: "India",
      teamB: "Australia",
      cycle: 1,
      lastSeq: 0
    });
  }

  if (match.innings > 2) {
    freshMatchState(match);
    await match.save();
  }

  // Initialize batter positions for older active matches.
  if (match.status === "live" && (!match.striker || !match.nonStriker)) {
    const team = match.innings === 1 ? match.teamA : match.teamB;
    const batters = squads[team].batters;
    const dismissed = Math.min(match.wickets || 0, 9);

    match.striker = batters[dismissed];
    match.nonStriker = batters[dismissed + 1];
    match.nextBatterIndex = dismissed + 2;

    await match.save();
  }

  return match;
};

// Reset creates a new cycle and retains previous ball history.
const resetDemoMatch = async () => {
  let match = await Match.findOne({ matchId: MATCH_ID });

  if (!match) {
    match = await Match.create({
      matchId: MATCH_ID,
      title: "India vs Australia",
      teamA: "India",
      teamB: "Australia",
      cycle: 1,
      lastSeq: 0
    });
  } else {
    freshMatchState(match);
  }

  await match.save();
  return match;
};

const generateDelivery = () => {
  const random = Math.random();

  if (random < 0.035) {
    return {
      runs: 0,
      extras: 1,
      extraType: "wide",
      totalRuns: 1,
      isLegal: false,
      isWicket: false,
      wicketType: ""
    };
  }

  if (random < 0.065) {
    const runs = randomFrom([0, 0, 1, 1, 2, 4, 6]);

    return {
      runs,
      extras: 1,
      extraType: "no-ball",
      totalRuns: runs + 1,
      isLegal: false,
      isWicket: false,
      wicketType: ""
    };
  }

  const outcomes = [
    0, 0, 0, 0, 1, 1, 1, 1,
    2, 2, 3, 4, 4, 6
  ];

  const isWicket = Math.random() < 0.035;
  const runs = isWicket ? 0 : randomFrom(outcomes);

  return {
    runs,
    extras: 0,
    extraType: "none",
    totalRuns: runs,
    isLegal: true,
    isWicket,
    wicketType: isWicket
      ? randomFrom(["caught", "bowled", "lbw", "run out"])
      : ""
  };
};

const getBowler = async (
  match,
  bowlingSquad,
  innings,
  over
) => {
  if (match.currentBowler) {
    return match.currentBowler;
  }

  const previousBalls = await Ball.find({
    matchId: MATCH_ID,
    cycle: match.cycle,
    innings,
    bowler: { $exists: true, $ne: "" }
  }).select("bowler over isLegal").lean();

  const legalCounts = {};

  previousBalls.forEach((ball) => {
    if (ball.isLegal !== false) {
      legalCounts[ball.bowler] =
        (legalCounts[ball.bowler] || 0) + 1;
    }
  });

  const eligible = bowlingSquad.bowlers.filter(
    (name) => (legalCounts[name] || 0) < 24
  );

  const options = eligible.length
    ? eligible
    : bowlingSquad.bowlers;

  const previousOverBowler = previousBalls.find(
    (ball) => ball.over === over - 1
  )?.bowler;

  const available = options.filter(
    (name) => name !== previousOverBowler
  );

  return randomFrom(available.length ? available : options);
};

const simulateOneBall = async (io) => {
  const match = await Match.findOne({ matchId: MATCH_ID });

  if (!match || match.status !== "live") return null;
  if (![1, 2].includes(match.innings)) return null;

  const innings = match.innings;
  const cycle = match.cycle || 1;

  const battingTeam =
    innings === 1 ? match.teamA : match.teamB;

  const bowlingTeam =
    innings === 1 ? match.teamB : match.teamA;

  const battingSquad = squads[battingTeam];
  const bowlingSquad = squads[bowlingTeam];

  if (!battingSquad || !bowlingSquad) {
    throw new Error("Team squad not found");
  }

  if (!match.striker || !match.nonStriker) {
    match.striker = battingSquad.batters[0];
    match.nonStriker = battingSquad.batters[1];
    match.nextBatterIndex = 2;
  }

  const delivery = generateDelivery();

  const over = Math.floor(match.legalBalls / BALLS_PER_OVER);
  const ballNumber = (match.legalBalls % BALLS_PER_OVER) + 1;

  const batsman = match.striker;
  const nonStriker = match.nonStriker;

  const bowler = await getBowler(
    match,
    bowlingSquad,
    innings,
    over
  );

  // Atomically reserve the next sequence number.
// Only one simulator execution can reserve a given sequence.
const previousLastSeq = match.lastSeq || 0;

const reservedMatch = await Match.findOneAndUpdate(
  {
    _id: match._id,
    cycle,
    innings,
    status: "live",
    lastSeq: previousLastSeq
  },
  {
    $inc: { lastSeq: 1 }
  },
  {
    new: true
  }
);

if (!reservedMatch) {
  console.log("Another simulator reserved the next ball. Skipping.");
  return null;
}

const seq = reservedMatch.lastSeq;

  const newBall = await Ball.create({
    matchId: MATCH_ID,
    cycle,
    innings,
    seq,
    over,
    ball: ballNumber,
    batsman,
    nonStriker,
    bowler,
    ...delivery,
    commentary: delivery.isWicket
      ? `WICKET! ${batsman} is dismissed by ${bowler}.`
      : delivery.extraType !== "none"
        ? `${delivery.extraType.toUpperCase()}! ${delivery.totalRuns} run(s).`
        : delivery.totalRuns === 0
          ? `${batsman} defends the ball. Dot ball!`
          : `${batsman} scores ${delivery.totalRuns} run(s).`
  });

  match.runs += delivery.totalRuns;
  match.totalBalls += 1;

  if (delivery.isLegal) {
    match.legalBalls += 1;
  }

  if (delivery.isWicket) {
    match.wickets += 1;
  }

  // Odd completed runs: change ends.
  if (delivery.runs % 2 === 1 && !delivery.isWicket) {
    [match.striker, match.nonStriker] =
      [match.nonStriker, match.striker];
  }

  // New batter replaces dismissed striker.
  if (delivery.isWicket && match.wickets < 10) {
    const next = battingSquad.batters[match.nextBatterIndex];

    if (next) {
      match.striker = next;
      match.nextBatterIndex += 1;
    }
  }

  const overComplete =
    delivery.isLegal &&
    match.legalBalls > 0 &&
    match.legalBalls % 6 === 0;

  if (overComplete) {
    [match.striker, match.nonStriker] =
      [match.nonStriker, match.striker];

    match.currentBowler = null;
  } else {
    match.currentBowler = bowler;
  }

  const inningsComplete =
    match.wickets >= 10 ||
    match.legalBalls >= MAX_OVERS * BALLS_PER_OVER;

  const chaseComplete =
    innings === 2 &&
    match.target !== null &&
    match.runs >= match.target;

  if (overComplete || inningsComplete || chaseComplete) {
    await scorePredictions(
      MATCH_ID,
      cycle,
      innings,
      over
    );
  }

  if (inningsComplete || chaseComplete) {
    const completedScore = {
      innings,
      battingTeam,
      runs: match.runs,
      wickets: match.wickets,
      legalBalls: match.legalBalls,
      totalBalls: match.totalBalls
    };

    match.inningsScores.push(completedScore);

    if (innings === 1) {
      match.innings = 2;
      match.target = match.runs + 1;

      match.runs = 0;
      match.wickets = 0;
      match.legalBalls = 0;
      match.totalBalls = 0;

      match.striker = null;
      match.nonStriker = null;
      match.nextBatterIndex = 2;
      match.currentBowler = null;

      console.log("Second innings started. Target:", match.target);
    } else {
      match.status = "completed";

      const first = match.inningsScores.find(
        (score) => score.innings === 1
      );

      if (chaseComplete && completedScore.wickets < 10) {
        match.result =
          `${match.teamB} won by ${10 - completedScore.wickets} wickets`;
      } else if (completedScore.runs === first.runs) {
        match.result = "Match tied";
      } else {
        match.result =
          `${match.teamA} won by ${first.runs - completedScore.runs} runs`;
      }

      console.log("MATCH COMPLETED:", match.result);
    }
  }

  await match.save();

  const payload = {
    type: "ball",
    ...newBall.toObject(),
    matchState: {
      status: match.status,
      innings: match.innings,
      runs: match.runs,
      wickets: match.wickets,
      legalBalls: match.legalBalls,
      target: match.target,
      result: match.result,
      inningsScores: match.inningsScores
    }
  };

  if (io) {
    io.to(`match:${MATCH_ID}`).emit("ball", payload);
  }

  broadcastBall(payload);

  return newBall;
};


let simulatorTimer = null;
let restartTimer = null;
let simulatorRunning = false;

const MATCH_RESTART_DELAY = 10000; // 10 seconds

const stopDemoSimulator = () => {
  simulatorRunning = false;

  if (simulatorTimer) {
    clearTimeout(simulatorTimer);
    simulatorTimer = null;
  }

  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
};

const scheduleNextMatch = (io) => {
  if (restartTimer) return;

  console.log(
    `Next demo match will start in ${MATCH_RESTART_DELAY / 1000} seconds.`
  );

  restartTimer = setTimeout(async () => {
    restartTimer = null;

    try {
      const match = await resetDemoMatch();

      console.log("NEW DEMO MATCH STARTED:", match.cycle);

      // Notify connected Socket.IO clients.
      if (io) {
        io.to(`match:${MATCH_ID}`).emit("match-reset", {
          matchId: MATCH_ID,
          cycle: match.cycle,
          status: match.status,
          innings: match.innings,
          runs: match.runs,
          wickets: match.wickets,
          legalBalls: match.legalBalls,
          inningsScores: match.inningsScores
        });
      }

      await startDemoSimulator(io);
    } catch (error) {
      console.error("Automatic match restart failed:", error);
      scheduleNextMatch(io);
    }
  }, MATCH_RESTART_DELAY);
};

const startDemoSimulator = async (io) => {
  if (simulatorRunning) return;

  try {
    const match = await initializeDemoMatch();

    if (!match) {
      console.error("Demo match could not be initialized.");
      return;
    }

    // Automatically start a new cycle after a completed match.
    if (match.status !== "live") {
      console.log("Match is completed. Scheduling automatic restart.");
      scheduleNextMatch(io);
      return;
    }

    simulatorRunning = true;
    console.log("Demo simulator started!");

    const runNextBall = async () => {
      if (!simulatorRunning) return;

      try {
        const ball = await simulateOneBall(io);

        if (ball) {
          console.log(
            `Ball #${ball.seq} | Innings ${ball.innings} | ${ball.totalRuns} runs`
          );
        }

        const updated = await Match.findOne({
          matchId: MATCH_ID
        });

        if (!updated || updated.status !== "live") {
          stopDemoSimulator();
          console.log("Match completed. Scheduling next match.");

          scheduleNextMatch(io);
          return;
        }
      } catch (error) {
        console.error("Simulator error:", error);
        stopDemoSimulator();
        return;
      }

      if (simulatorRunning) {
        simulatorTimer = setTimeout(runNextBall, 3000);
      }
    };

    simulatorTimer = setTimeout(runNextBall, 3000);
  } catch (error) {
    stopDemoSimulator();
    console.error("Simulator startup error:", error);
  }
};

module.exports = {
  initializeDemoMatch,
  simulateOneBall,
  startDemoSimulator,
  resetDemoMatch,
  stopDemoSimulator
};
