
const Match = require("../models/Match");
const Ball = require("../models/Ball");
const { broadcastBall } = require("./websocketService");
const Prediction = require("../models/Prediction");

// Generate random cricket delivery
const generateDelivery = () => {
  const random = Math.random();

  // Wide ball
  if (random < 0.04) {
    return {
      runs: 0,
      extras: 1,
      extraType: "wide",
      totalRuns: 1,
      isLegal: false,
      isWicket: false
    };
  }

  // No ball
  if (random < 0.07) {
    const runs = [0, 1, 4, 6][
      Math.floor(Math.random() * 4)
    ];

    return {
      runs,
      extras: 1,
      extraType: "no-ball",
      totalRuns: runs + 1,
      isLegal: false,
      isWicket: false
    };
  }

  // Normal delivery
  const outcomes = [0, 0, 1, 1, 2, 3, 4, 6];

  const runs = outcomes[
    Math.floor(Math.random() * outcomes.length)
  ];

  const isWicket = Math.random() < 0.05;

  return {
    runs: isWicket ? 0 : runs,
    extras: 0,
    extraType: "none",
    totalRuns: isWicket ? 0 : runs,
    isLegal: true,
    isWicket
  };
};

// Calculate improved prediction points
const calculatePredictionPoints = (predictedRuns, actualRuns) => {
  const difference = Math.abs(predictedRuns - actualRuns);

  if (difference === 0) return 10;
  if (difference === 1) return 7;
  if (difference === 2) return 5;
  if (difference === 3) return 3;
  if (difference === 4) return 1;

  return 0;
};

// Calculate prediction points after an over is completed
const scorePredictions = async (matchId, cycle, innings, over) => {
  const overBalls = await Ball.find({
    matchId,
    cycle,
    innings,
    over
  }).lean();

  const actualRuns = overBalls.reduce(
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
    const points = calculatePredictionPoints(
      prediction.predictedRuns,
      actualRuns
    );

    prediction.actualRuns = actualRuns;
    prediction.points = points;
    prediction.status = "scored";

    await prediction.save();

    console.log(
      `Prediction scored | User: ${prediction.userId} | Predicted: ${prediction.predictedRuns} | Actual: ${actualRuns} | Points: ${points}`
    );
  }

  console.log(
    `Over ${over + 1} completed | Actual runs: ${actualRuns} | Predictions scored: ${predictions.length}`
  );
};

// Initialize demo match
const initializeDemoMatch = async () => {
  let match = await Match.findOne({
    matchId: "demo"
  });

  if (!match) {
    match = await Match.create({
      matchId: "demo",
      title: "India vs Australia",
      teamA: "India",
      teamB: "Australia",
      status: "live",
      cycle: 1,
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      totalBalls: 0,
      lastSeq: 0
    });
  }

  // Migrate the old demo match if it has
  // already moved beyond innings 2.
  if (match.innings > 2) {
    match.cycle = (match.cycle || 1) + 1;
    match.innings = 1;
    match.runs = 0;
    match.wickets = 0;
    match.legalBalls = 0;
    match.totalBalls = 0;

    // Do not reset lastSeq.
    await match.save();

    console.log(
      `Demo match migrated to cycle ${match.cycle}`
    );
  }

  return match;
};

// Simulate one ball
const simulateOneBall = async (io) => {
  const match = await Match.findOne({
    matchId: "demo"
  });

  if (!match || match.status !== "live") {
    return null;
  }

  const delivery = generateDelivery();

  const seq = match.lastSeq + 1;

  const over = Math.floor(match.legalBalls / 6);
  const ballNumber = (match.legalBalls % 6) + 1;

  // Save delivery before changing innings
  const newBall = await Ball.create({
    matchId: "demo",
    cycle: match.cycle || 1,
    innings: match.innings,
    seq,
    over,
    ball: ballNumber,
    batsman: "Demo Batsman",
    bowler: "Demo Bowler",
    ...delivery,
    commentary: delivery.isWicket
      ? "WICKET! The batter is dismissed!"
      : `${delivery.totalRuns} run${delivery.totalRuns === 1 ? "" : "s"} scored!`
  });

  // Update scoreboard
  match.runs += delivery.totalRuns;

  if (delivery.isWicket) {
    match.wickets += 1;
  }

  match.totalBalls += 1;

  if (delivery.isLegal) {
    match.legalBalls += 1;
  }

  match.lastSeq = seq;

  // Check if current innings is complete
  const inningsComplete =
    match.wickets >= 10 ||
    match.legalBalls >= 120;

  // Score predictions when over or innings completes
  const overComplete =
    delivery.isLegal && match.legalBalls % 6 === 0;

  if (overComplete || inningsComplete) {
    await scorePredictions(
      "demo",
      newBall.cycle,
      newBall.innings,
      newBall.over
    );
  }

  if (inningsComplete) {
    if (match.innings === 1) {
      // Start second innings
      match.innings = 2;
      match.runs = 0;
      match.wickets = 0;
      match.legalBalls = 0;
      match.totalBalls = 0;

      console.log(
        "First innings completed. Second innings started!"
      );

    } else {
      // Both innings completed.
      // Start a fresh demo cycle.
      match.cycle = (match.cycle || 1) + 1;
      match.innings = 1;
      match.runs = 0;
      match.wickets = 0;
      match.legalBalls = 0;
      match.totalBalls = 0;

      console.log(
        `Match cycle completed. Starting cycle ${match.cycle}`
      );
    }
  }

  await match.save();

  // Broadcast to Socket.IO fans
  if (io) {
    io.to(`match:${match.matchId}`).emit("ball", {
      type: "ball",
      ...newBall.toObject()
    });
  }

  // Broadcast to native WebSocket fans
  broadcastBall(newBall);

  return newBall;
};

// Simulator state
let simulatorTimer = null;
let simulatorRunning = false;

// Start always-live demo simulator
const startDemoSimulator = async (io) => {
  if (simulatorRunning) return;

  await initializeDemoMatch();

  simulatorRunning = true;

  console.log("Demo cricket simulator started!");

  const runNextBall = async () => {
    if (!simulatorRunning) return;

    try {
      const ball = await simulateOneBall(io);

      if (ball) {
        console.log(
          `Ball #${ball.seq} | Cycle ${ball.cycle} | Innings ${ball.innings} | ${ball.totalRuns} runs | ${
            ball.isWicket ? "WICKET" : "No wicket"
          }`
        );
      }

    } catch (error) {
      console.error(
        "Simulator error:",
        error.message
      );
    }

    if (simulatorRunning) {
      simulatorTimer = setTimeout(
        runNextBall,
        3000
      );
    }
  };

  runNextBall();
};

module.exports = {
  initializeDemoMatch,
  simulateOneBall,
  startDemoSimulator
};
