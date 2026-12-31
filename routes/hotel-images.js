const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

const Listing = require("../models/listing");
const HotelImage = require("../models/hotelImage");
const wrapAsync = require("../utils/wrapAsync");

router.get("/:id", wrapAsync(async (req, res) => {

  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.sendStatus(404);
  }

  const hotel = await Listing.findById(req.params.id)
    .select("owner approvalStatus")
    .lean();

  if (!hotel) {
    return res.sendStatus(404);
  }

  const user = req.user;

  const permitted =
    hotel.approvalStatus === "approved" ||
    user?.role === "super_admin" ||
    (
      user?.role === "hotel_owner" &&
      String(hotel.owner) === String(user._id)
    ) ||
    (
      user?.role === "approval_admin" &&
      ["pending", "approved", "rejected"]
        .includes(hotel.approvalStatus)
    );

  if (!permitted) {
    return res.sendStatus(404);
  }

  const image = await HotelImage.findById(hotel._id)
    .select("+data");

  if (!image) {
    return res.sendStatus(404);
  }

  res.set("Content-Type", image.mimeType);
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "private, no-store");

  res.send(Buffer.from(image.data));

}));

module.exports = router;
