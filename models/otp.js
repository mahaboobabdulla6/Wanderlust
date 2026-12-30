const mongoose = require("mongoose");

const otpSchema = new mongoose.Schema({

  _id: String,

  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },

  purpose: {
    type: String,
    enum: ["login", "reset"],
    required: true
  },

  nonce: {
    type: String,
    required: true
  },

  digest: {
    type: String,
    required: true
  },

  authVersion: {
    type: Number,
    required: true
  },

  attemptsRemaining: {
    type: Number,
    default: 5
  },

  nextSendAt: {
    type: Date,
    required: true
  },

  expiresAt: {
    type: Date,
    required: true
  }

}, {
  versionKey: false
});

otpSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports = mongoose.model("Otp", otpSchema);
