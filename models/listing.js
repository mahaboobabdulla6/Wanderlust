const mongoose = require("mongoose");
const { type } = require("os");
const Schema = mongoose.Schema;
const Review = require("./review.js");

const listingSchema = new Schema({
  title: {
    type: String,
  },

  description: {
    type: String,
  },

  image: {
    url: String,
    filename: String,
  },

  price: Number,

  location: String,

  country: String,

  reviews: [
    {
      type: Schema.Types.ObjectId,
      ref: "Review",
    },
  ],
  owner: {
    type: Schema.Types.ObjectId,
    ref: "User",
  },
  geometry: {
    type: {
      type: String,
      enum: ["Point"],
      required: true,
    },
    coordinates: {
      type: [Number],
      required: true,
    },
  },
  category: {
    type: String,
    enum: ["mountains", "rooms", "farms", "castles", "boats"],
  },
});

listingSchema.add({
  approvalStatus: {
    type: String,
    enum: [
      "pending",
      "approved",
      "rejected",
      "suspended",
      "archived",
    ],
    default: "pending",
    index: true,
  },

  approvalChangedBy: {
    type: Schema.Types.ObjectId,
    ref: "User",
  },

  approvalChangedAt: {
    type: Date,
  },

  approvalReason: {
    type: String,
    maxlength: 1000,
  },
});

listingSchema.add({
  approvalHistory: [{
    action: String,
    status: String,
    actor: {
      type: Schema.Types.ObjectId,
      ref: "User"
    },
    actorRole: String,
    reason: String,
    at: Date
  }]
});

listingSchema.add({
  bookingRevision: {
    type: Number,
    default: 0
  }
});

listingSchema.add({
  address: {
    type: String,
    maxlength: 300
  },

  amenities: [{
    type: String,
    enum: [
      "WiFi",
      "AC",
      "Parking",
      "Breakfast",
      "Pool",
      "Restaurant",
      "Elevator",
      "Room Service"
    ]
  }]
});

listingSchema.add({
  approvalVersion: {
    type: Number,
    default: 0
  }
});

listingSchema.index({ owner: 1, approvalStatus: 1 });

listingSchema.post("findOneAndDelete", async (listing) => {
  if (listing) {
    await Review.deleteMany({ _id: { $in: listing.reviews } });
  }
});

const Listing = mongoose.model("Listing", listingSchema);
module.exports = Listing;
