
const mongoose = require("mongoose");

const inningsScoreSchema = new mongoose.Schema(
  {
    innings: Number,
    battingTeam: String,
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    totalBalls: { type: Number, default: 0 }
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true
    },
    title: {
      type: String,
      default: "India vs Australia"
    },
    teamA: {
      type: String,
      default: "India"
    },
    teamB: {
      type: String,
      default: "Australia"
    },
    status: {
      type: String,
      enum: ["live", "completed", "upcoming"],
      default: "live"
    },
    innings: { type: Number, default: 1 },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    totalBalls: { type: Number, default: 0 },
    lastSeq: { type: Number, default: 0 },
    cycle: { type: Number, default: 1 },
    inningsScores: {
      type: [inningsScoreSchema],
      default: []
    },
    target: {
      type: Number,
      default: null
    },
    result: {
      type: String,
      default: ""
    },

    // Current batting state
    striker: {
      type: String,
      default: null
    },
    nonStriker: {
      type: String,
      default: null
    },
    nextBatterIndex: {
      type: Number,
      default: 2
    },
    currentBowler: {
      type: String,
      default: null
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Match", matchSchema);
