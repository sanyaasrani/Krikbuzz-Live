
const mongoose = require("mongoose");

const chatSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      default: "demo",
      index: true
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500
    },

    status: {
      type: String,
      enum: ["visible", "blocked"],
      default: "visible"
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Chat", chatSchema);