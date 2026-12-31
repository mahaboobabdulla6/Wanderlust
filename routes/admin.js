const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");

const router = express.Router();

const Listing = require("../models/listing");
const User = require("../models/user");
const Room = require("../models/room");

const wrapAsync = require("../utils/wrapAsync");
const {
  isSuperAdmin,
  isHotelOwner
} = require("../middleware");

const { hotelScope } = require("../utils/hotel-access");

// Protect all admin routes
router.use((req, res, next) => {
  res.locals.managementBase = req.baseUrl;

  if (req.baseUrl === "/admin") {
    return isSuperAdmin(req, res, next);
  }

  if (req.baseUrl === "/management") {
    return isHotelOwner(req, res, next);
  }

  return res.status(403).send("Access denied");
});

// Generate admin CSRF token
function csrfToken(req) {
  if (!req.session.adminCsrf) {
    req.session.adminCsrf =
      crypto.randomBytes(32).toString("hex");
  }

  return req.session.adminCsrf;
}

// Verify admin CSRF token
function verifyCsrf(req, res, next) {
  if (
    !req.session.adminCsrf ||
    req.body?.csrfToken !== req.session.adminCsrf
  ) {
    return res.status(403).send("Invalid admin request");
  }

  next();
}

// Admin dashboard
router.get("/", wrapAsync(async (req, res) => {

  const listings = await Listing.find(
    hotelScope(req.user)
  ).lean();

  const hotelIds = listings.map(hotel => hotel._id);

  const totalRooms = await Room.countDocuments({
    listing: { $in: hotelIds }
  });

  const totalCustomers = req.user.role === "super_admin"
    ? await User.countDocuments({ role: "customer" })
    : (await Room.distinct("reservations.customer", {
        listing: { $in: hotelIds }
      })).length;

  res.render("admin/index.ejs", {
    listings,
    totalListings: listings.length,
    totalCustomers,
    totalRooms
  });

}));

// Display rooms for a hotel
router.get(
  "/rooms/:listingId",
  wrapAsync(async (req, res) => {

    const { listingId } = req.params;

    if (!mongoose.isObjectIdOrHexString(listingId)) {
      return res.status(400).send("Invalid hotel ID");
    }

    const listing = await Listing.findOne({
      _id: listingId,
      ...hotelScope(req.user)
    }).lean();

    if (!listing) {
      return res.status(404).send("Hotel not found");
    }

    const rooms = await Room.find({
      listing: listingId
    }).lean();

    res.render("admin/rooms.ejs", {
      listing,
      rooms,
      csrfToken: csrfToken(req)
    });

  })
);

// Add a room
router.post(
  "/rooms/:listingId",
  verifyCsrf,
  wrapAsync(async (req, res) => {

    const { listingId } = req.params;

    if (!mongoose.isObjectIdOrHexString(listingId)) {
      return res.status(400).send("Invalid hotel ID");
    }

    const listing = await Listing.findOne({
      _id: listingId,
      ...hotelScope(req.user, true)
    });

    if (!listing) {
      return res.status(404).send("Hotel not found");
    }

    const roomNumber =
      typeof req.body.roomNumber === "string"
        ? req.body.roomNumber.trim()
        : "";

    const roomType = req.body.roomType;
    const pricePerNight = Number(req.body.pricePerNight);
    const capacity = Number(req.body.capacity);

    const allowedTypes = [
      "Standard",
      "Deluxe",
      "Suite",
      "Family"
    ];

    if (
      !roomNumber ||
      roomNumber.length > 40 ||
      !allowedTypes.includes(roomType) ||
      !Number.isInteger(pricePerNight) ||
      pricePerNight < 1 ||
      pricePerNight > 1000000 ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 12
    ) {
      return res.status(400).send("Invalid room details");
    }

    try {

      await Room.create({
        listing: listingId,
        roomNumber,
        roomType,
        pricePerNight,
        capacity,
        active: true
      });

    } catch (err) {

      if (err.code === 11000) {
        return res.status(409).send(
          "This room number already exists for this hotel"
        );
      }

      throw err;
    }

    req.flash("success", "Room added successfully");

    res.redirect(`${req.baseUrl}/rooms/${listingId}`);

  })
);

// Update room price
router.post(
  "/rooms/:roomId/price",
  verifyCsrf,
  wrapAsync(async (req, res) => {

    const { roomId } = req.params;
    const price = Number(req.body.pricePerNight);

    if (!mongoose.isObjectIdOrHexString(roomId)) {
      return res.status(400).send("Invalid room ID");
    }

    if (
      !Number.isInteger(price) ||
      price < 1 ||
      price > 1000000
    ) {
      return res.status(400).send("Invalid room price");
    }

    const room = await Room.findOneAndUpdate(
      {
        _id: roomId,
        listing: {
          $in: await Listing.distinct(
            "_id",
            hotelScope(req.user, true)
          )
        }
      },
      { $set: { pricePerNight: price } },
      { returnDocument: "after", runValidators: true }
    );

    if (!room) {
      return res.status(404).send("Room not found");
    }

    res.redirect(`${req.baseUrl}/rooms/${room.listing}`);

  })
);

// Activate or deactivate room
router.post(
  "/rooms/:roomId/status",
  verifyCsrf,
  wrapAsync(async (req, res) => {

    const { roomId } = req.params;

    if (!mongoose.isObjectIdOrHexString(roomId)) {
      return res.status(400).send("Invalid room ID");
    }

    if (!["true", "false"].includes(req.body.active)) {
      return res.status(400).send("Invalid room status");
    }

    const room = await Room.findOneAndUpdate(
      {
        _id: roomId,
        listing: {
          $in: await Listing.distinct(
            "_id",
            hotelScope(req.user, true)
          )
        }
      },
      {
        $set: {
          active: req.body.active === "true"
        }
      },
      { returnDocument: "after", runValidators: true }
    );

    if (!room) {
      return res.status(404).send("Room not found");
    }

    res.redirect(`${req.baseUrl}/rooms/${room.listing}`);

  })
);

// View all customer reservations
router.get(
  "/reservations",
  wrapAsync(async (req, res) => {

    const rooms = await Room.find({
      listing: {
        $in: await Listing.distinct(
          "_id",
          hotelScope(req.user)
        )
      },
      "reservations.0": { $exists: true }
    })
      .populate("listing", "title location")
      .populate("reservations.customer", "username")
      .lean();

    const bookings = [];

    for (const room of rooms) {

      for (const reservation of room.reservations) {

        bookings.push({
          ...reservation,
          hotel: room.listing,
          roomNumber: room.roomNumber,
          roomType: room.roomType
        });

      }

    }

    res.render("admin/reservations.ejs", {
      bookings
    });

  })
);

module.exports = router;
