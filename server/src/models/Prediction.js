
const mongoose = require("mongoose");

const predictionSchema = new mongoose.Schema(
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
      required: true
    },

    over: {
      type: Number,
      required: true
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    predictedRuns: {
      type: Number,
      required: true,
      min: 0,
      max: 36
    },

    actualRuns: {
      type: Number,
      default: null
    },

    points: {
      type: Number,
      default: 0
    },

    status: {
      type: String,
      enum: ["pending", "scored"],
      default: "pending"
    }
  },
  { timestamps: true }
);

// One prediction per user per over per cycle
predictionSchema.index(
  {
    matchId: 1,
    cycle: 1,
    innings: 1,
    over: 1,
    userId: 1
  },
  { unique: true }
);

module.exports = mongoose.model("Prediction", predictionSchema);