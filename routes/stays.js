const express = require("express");

const router = express.Router();

const Listing = require("../models/listing");
const Room = require("../models/room");
const wrapAsync = require("../utils/wrapAsync");

const {
  parseSearch,
  roomFilter,
  roomQuery
} = require("../utils/stay-search");

router.get("/", wrapAsync(async (req, res) => {

  const search = parseSearch(req.query);

  const filter = {
    approvalStatus: "approved"
  };

  if (search.destination) {

    const escaped = search.destination.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );

    const pattern = new RegExp(escaped, "i");

    filter.$or = [
      { title: pattern },
      { location: pattern },
      { country: pattern }
    ];

  }

  let listings = await Listing.find(filter)

    .select(
      "title description image location country address amenities"
    )

    .sort({ title: 1 })

    .lean();

  const hotelIds = listings.map(
    listing => listing._id
  );

  const inventory = await Room.aggregate([

    {
      $match: roomFilter(hotelIds, search)
    },

    {
      $group: {
        _id: "$listing",

        startingPrice: {
          $min: "$pricePerNight"
        },

        availableRooms: {
          $sum: 1
        }
      }
    }

  ]);

  const inventoryMap = new Map(

    inventory.map(room => [
      String(room._id),
      room
    ])

  );

  listings = listings.map(listing => {

    const rooms = inventoryMap.get(
      String(listing._id)
    );

    return {
      ...listing,

      startingPrice:
        rooms?.startingPrice ?? null,

      availableRooms:
        rooms?.availableRooms ?? 0
    };

  });

  if (
    search.checkIn ||
    search.guests > 1 ||
    search.maxPrice !== null
  ) {

    listings = listings.filter(
      listing => listing.availableRooms > 0
    );

  }

  if (search.sort === "low") {

    listings.sort(
      (a, b) =>
        (a.startingPrice ?? Infinity) -
        (b.startingPrice ?? Infinity)
    );

  }

  if (search.sort === "high") {

    listings.sort(
      (a, b) =>
        (b.startingPrice ?? -1) -
        (a.startingPrice ?? -1)
    );

  }

  res.render("stays/index.ejs", {

    listings,

    search,

    roomQuery: roomQuery(search)

  });

}));

module.exports = router;
