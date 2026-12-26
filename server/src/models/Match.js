
const mongoose = require("mongoose");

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

    innings: {
      type: Number,
      default: 1
    },

    runs: {
      type: Number,
      default: 0
    },

    wickets: {
      type: Number,
      default: 0
    },

    legalBalls: {
      type: Number,
      default: 0
    },

    totalBalls: {
      type: Number,
      default: 0
    },

    lastSeq: {
      type: Number,
      default: 0
    },
    cycle: {
  type: Number,
  default: 1
},
  },
  { timestamps: true }
);

module.exports = mongoose.model("Match", matchSchema);
