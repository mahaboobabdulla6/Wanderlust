const mongoose = require("mongoose");

const schema = new mongoose.Schema({

  _id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Listing"
  },

  data: {
    type: Buffer,
    required: true,
    select: false
  },

  mimeType: {
    type: String,
    enum: ["image/jpeg", "image/png"],
    required: true
  }

}, {
  timestamps: true
});

module.exports =
  mongoose.model("HotelImage", schema);
