const mongoose = require("mongoose");

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true
    },
    cycle: {
      type: Number,
      default: 1
    },
    innings: {
      type: Number,
      default: 1
    },
    seq: {
      type: Number,
      required: true
    },
    over: {
      type: Number,
      required: true
    },
    ball: {
      type: Number,
      required: true
    },
    batsman: String,
    nonStriker: String,
    bowler: String,
    runs: {
      type: Number,
      default: 0
    },
    extras: {
      type: Number,
      default: 0
    },
    extraType: {
      type: String,
      enum: ["none", "wide", "no-ball", "bye", "leg-bye"],
      default: "none"
    },
    totalRuns: {
      type: Number,
      default: 0
    },
    isWicket: {
      type: Boolean,
      default: false
    },
    wicketType: String,
    isLegal: {
      type: Boolean,
      default: true
    },
    commentary: {
      type: String,
      default: ""
    }
  },
  { timestamps: true }
);

ballSchema.index(
  { matchId: 1, cycle: 1, innings: 1, seq: 1 },
  { unique: true }
);

module.exports = mongoose.model("Ball", ballSchema);