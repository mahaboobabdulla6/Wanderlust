const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");

const router = express.Router();

const Room = require("../models/room");
const Listing = require("../models/listing");

const {
  parseSearch,
  roomFilter
} = require("../utils/stay-search");


const wrapAsync = require("../utils/wrapAsync");
const { isCustomer } = require("../middleware");

// Generate CSRF token
function csrfToken(req) {
  if (!req.session.bookingCsrf) {
    req.session.bookingCsrf =
      crypto.randomBytes(32).toString("hex");
  }

  return req.session.bookingCsrf;
}

// Verify CSRF token
function verifyCsrf(req, res, next) {
  if (
    !req.session.bookingCsrf ||
    req.body?.csrfToken !== req.session.bookingCsrf
  ) {
    return res.status(403).send("Invalid booking request");
  }

  next();
}

// Validate date format
function parseDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return null;
  }

  const date = new Date(value + "T00:00:00Z");

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return date;
}

// Display hotel rooms
router.get(
  "/rooms/:listingId",
  wrapAsync(async (req, res) => {

    const { listingId } = req.params;

    if (!mongoose.isObjectIdOrHexString(listingId)) {
      return res.status(400).send("Invalid hotel ID");
    }

    const listing = await Listing.findOne({
      _id: listingId,
      approvalStatus: "approved"
    }).lean();

    if (!listing) {
      return res.status(404).send("Hotel not found");
    }

    const search = parseSearch(req.query);

    const rooms = await Room.find(
      roomFilter([listing._id], search)
    )
      .select("roomType pricePerNight capacity")
      .sort({ pricePerNight: 1 })
      .lean();

    res.render("stays/rooms.ejs", {
      listing,
      rooms,
      search,
      csrfToken: csrfToken(req)
    });

  })
);

// Create reservation
router.post(
  "/rooms/:roomId/reserve",
  isCustomer,
  verifyCsrf,
  wrapAsync(async (req, res) => {

    const { roomId } = req.params;

    if (!mongoose.isObjectIdOrHexString(roomId)) {
      return res.status(400).send("Invalid room ID");
    }

    const checkIn = parseDate(req.body.checkIn);
    const checkOut = parseDate(req.body.checkOut);
    const guests = Number(req.body.guests);

    const today = parseDate(
      new Date().toISOString().slice(0, 10)
    );

    // Validate booking dates
    if (
      !checkIn ||
      !checkOut ||
      checkIn < today ||
      checkOut <= checkIn
    ) {
      return res.status(400).send("Invalid booking dates");
    }

    // Validate guest count
    if (!Number.isInteger(guests) || guests < 1) {
      return res.status(400).send("Invalid guest count");
    }

    const nights =
      (checkOut - checkIn) / (1000 * 60 * 60 * 24);

    if (nights > 30) {
      return res.status(400).send(
        "Maximum stay is 30 nights"
      );
    }

    const room = await Room.findById(roomId).lean();

    if (!room || !room.active) {
      return res.status(404).send("Room unavailable");
    }

    const approvedHotel = await Listing.exists({
      _id: room.listing,
      approvalStatus: "approved"
    });

    if (!approvedHotel) {
      return res.status(404).send("Hotel unavailable");
    }

    if (guests > room.capacity) {
      return res.status(400).send("Room capacity exceeded");
    }

    // Calculate booking price on the server
    const reservation = {
      reference: crypto.randomUUID(),
      customer: req.user._id,
      checkIn,
      checkOut,
      guests,
      nightlyPrice: room.pricePerNight,
      totalPrice: room.pricePerNight * nights,
      status: "confirmed"
    };

    // Prevent overlapping reservations
    const updatedRoom = await mongoose.connection.transaction(
      async session => {

        const hotelGate = await Listing.updateOne(
          {
            _id: room.listing,
            approvalStatus: "approved"
          },
          {
            $inc: { bookingRevision: 1 }
          },
          { session }
        );

        if (!hotelGate.matchedCount) {
          return null;
        }

    return Room.findOneAndUpdate(
      {
        _id: roomId,
        listing: room.listing,
        active: true,
        capacity: { $gte: guests },
        pricePerNight: room.pricePerNight,

        reservations: {
          $not: {
            $elemMatch: {
              status: "confirmed",
              checkIn: { $lt: checkOut },
              checkOut: { $gt: checkIn }
            }
          }
        }
      },
      {
        $push: {
          reservations: reservation
        }
      },
      {
        returnDocument: "after", session,
        runValidators: true
      }
    );

      }
    );

    if (!updatedRoom) {
      const params = new URLSearchParams({
        checkIn: req.body.checkIn,
        checkOut: req.body.checkOut,
        guests: String(guests)
      });

      return res.status(409).render(
        "stays/booking-error.ejs",
        {
          backUrl: `/stays/rooms/${room.listing}?${params}`
        }
      );
    }

    req.flash("success", "Booking successful");

    res.redirect("/stays/my-bookings");

  })
);

// Display customer booking history
router.get(
  "/my-bookings",
  isCustomer,
  wrapAsync(async (req, res) => {

    const rooms = await Room.find({
      "reservations.customer": req.user._id
    })
      .populate("listing", "title location")
      .lean();

    const bookings = [];

    for (const room of rooms) {

      for (const reservation of room.reservations) {

        if (
          String(reservation.customer) ===
          String(req.user._id)
        ) {

          bookings.push({
            ...reservation,
            roomType: room.roomType,
            hotel: room.listing
          });

        }

      }

    }

    res.render("stays/bookings.ejs", {
      bookings,
      csrfToken: csrfToken(req)
    });

  })
);

// Cancel customer reservation
router.post(
  "/bookings/:reference/cancel",
  isCustomer,
  verifyCsrf,
  wrapAsync(async (req, res) => {

    const result = await Room.updateOne(
      {
        reservations: {
          $elemMatch: {
            reference: req.params.reference,
            customer: req.user._id,
            status: "confirmed"
          }
        }
      },
      {
        $set: {
          "reservations.$.status": "cancelled"
        }
      }
    );

    if (!result.modifiedCount) {
      return res.status(404).send("Booking not found");
    }

    req.flash("success", "Booking cancelled");

    res.redirect("/stays/my-bookings");

  })
);

module.exports = router;
