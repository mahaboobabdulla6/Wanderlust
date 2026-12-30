const express = require("express");
const router = express.Router();
const Listing = require("../models/listing");
const wrapAsync = require("../utils/wrapAsync");

router.get("/", wrapAsync(async (req, res) => {
  const listings = await Listing.find({})
    .select("title description image price location country category")
    .lean();

  res.render("stays/index.ejs", { listings });
}));

module.exports = router;
