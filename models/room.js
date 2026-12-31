const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const reservationSchema = new Schema({
  reference: {
    type: String,
    required: true,
  },

  customer: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  checkIn: {
    type: Date,
    required: true,
  },

  checkOut: {
    type: Date,
    required: true,
  },

  guests: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isInteger,
  },

  nightlyPrice: {
    type: Number,
    required: true,
    min: 0,
  },

  totalPrice: {
    type: Number,
    required: true,
    min: 0,
  },

  status: {
    type: String,
    enum: ["confirmed", "cancelled"],
    default: "confirmed",
  },

}, { timestamps: true });

const roomSchema = new Schema({
  listing: {
    type: Schema.Types.ObjectId,
    ref: "Listing",
    required: true,
  },

  roomNumber: {
    type: String,
    required: true,
    trim: true,
  },

  roomType: {
    type: String,
    enum: ["Standard", "Deluxe", "Suite", "Family"],
    required: true,
  },

  pricePerNight: {
    type: Number,
    required: true,
    min: 1,
  },

  capacity: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isInteger,
  },

  active: {
    type: Boolean,
    default: true,
  },

  reservations: [reservationSchema],

}, { timestamps: true });

roomSchema.index(
  { listing: 1, roomNumber: 1 },
  { unique: true }
);

roomSchema.index({
  "reservations.customer": 1
});

module.exports = mongoose.model("Room", roomSchema);
