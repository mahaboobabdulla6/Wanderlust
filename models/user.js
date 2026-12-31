const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const plugin = require("passport-local-mongoose");
const passportLocalMongoose = plugin.default || plugin;

const userSchema = new Schema({
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    unique: true,
  },

  role: {
    type: String,
    enum: [
      "customer",
      "hotel_owner",
      "approval_admin",
      "super_admin",
    ],
    default: "customer",
    required: true,
  },
});

userSchema.add({
  accountStatus: {
    type: String,
    enum: ["active", "suspended"],
    default: "active",
  },
});

userSchema.add({
  accessHistory: [{
    action: String,
    actor: {
      type: Schema.Types.ObjectId,
      ref: "User"
    },
    at: Date
  }]
});

userSchema.add({
  emailVerified: {
    type: Boolean,
    default: false,
  },

  authVersion: {
    type: Number,
    default: 0,
  },
});

userSchema.plugin(passportLocalMongoose);

module.exports = mongoose.model("User", userSchema);
