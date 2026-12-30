const express = require("express");
const mongoose = require("mongoose");
const Joi = require("joi");
const multer = require("multer");

const router = express.Router();

const Listing = require("../models/listing");
const HotelImage = require("../models/hotelImage");

const wrapAsync = require("../utils/wrapAsync");
const { token, verify } = require("../utils/csrf");
const { hotelScope } = require("../utils/hotel-access");
const { rateLimit } = require("../utils/otp");

const {
  isSuperAdmin,
  isHotelOwner,
  canManageHotel,
  requireSameOriginListing
} = require("../middleware");

const ExpressError = require("../utils/ExpressError");

router.use((req, res, next) => {

  if (req.baseUrl === "/admin/hotels") {
    res.locals.managementBase = "/admin";
    return isSuperAdmin(req, res, next);
  }

  if (req.baseUrl === "/management/hotels") {
    res.locals.managementBase = "/management";
    return isHotelOwner(req, res, next);
  }

  res.status(403).send("Access denied");

});

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 1024 * 1024,
    files: 1,
    fields: 24,
    fieldSize: 8192,
    parts: 25
  },

  fileFilter(req, file, callback) {

    if (!["image/jpeg", "image/png"]
        .includes(file.mimetype)) {

      return callback(
        new Error("Only JPG and PNG images are allowed")
      );
    }

    callback(null, true);

  }
});

function uploadPhoto(req, res, next) {

  upload.single("photo")(req, res, err => {

    if (err) {
      return res.status(400).send(
        "Upload a JPG or PNG image under 1 MB"
      );
    }

    if (req.file) {

      const data = req.file.buffer;

      const png =
        data.length >= 20 &&
        data.subarray(0, 8).equals(
          Buffer.from("89504e470d0a1a0a", "hex")
        );

      const jpeg =
        data.length >= 4 &&
        data[0] === 255 &&
        data[1] === 216 &&
        data[2] === 255 &&
        data[data.length - 2] === 255 &&
        data[data.length - 1] === 217;

      if (
        (req.file.mimetype === "image/png" && !png) ||
        (req.file.mimetype === "image/jpeg" && !jpeg)
      ) {
        return res.status(400).send(
          "Invalid image file"
        );
      }

    }

    next();

  });

}

const limitWrites = wrapAsync(async (req, res, next) => {

  if (!await rateLimit(
    `hotel-write:${req.user._id}`,
    20,
    3600
  )) {

    return res.status(429).send(
      "Too many hotel updates"
    );

  }

  next();

});

const schema = Joi.object({

  title: Joi.string().trim().min(3).max(120).required(),

  description: Joi.string()
    .trim().min(10).max(2000).required(),

  address: Joi.string()
    .trim().min(5).max(300).required(),

  location: Joi.string().trim().max(80).required(),

  country: Joi.string().trim().max(80).required(),

  price: Joi.number()
    .integer().min(1).max(1000000).required(),

  latitude: Joi.number().min(-90).max(90).required(),

  longitude: Joi.number().min(-180).max(180).required(),

  amenities: Joi.array().items(
    Joi.string().valid(
      "WiFi", "AC", "Parking", "Breakfast",
      "Pool", "Restaurant", "Elevator",
      "Room Service"
    )
  ).unique().max(8)

});

function hotelFields(body) {

  const { value, error } = schema.validate({

    title: body.title,
    description: body.description,
    address: body.address,
    location: body.location,
    country: body.country,
    price: body.price,
    latitude: body.latitude,
    longitude: body.longitude,

    amenities:
      body.amenities === undefined
        ? []
        : [].concat(body.amenities)

  });

  if (error) {
    throw new ExpressError(400, "Invalid hotel details");
  }

  return {

    title: value.title,
    description: value.description,
    address: value.address,
    location: value.location,
    country: value.country,
    price: value.price,
    amenities: value.amenities,

    category: "rooms",

    geometry: {
      type: "Point",
      coordinates: [
        value.longitude,
        value.latitude
      ]
    }

  };

}

// Display new hotel form

router.get("/new", (req, res) => {

  res.render("admin/hotel-editor.ejs", {

    listing: null,

    csrfToken: token(req, "hotelEditorCsrf")

  });

});

// Create hotel

router.post(
  "/",
  requireSameOriginListing,
  limitWrites,
  uploadPhoto,
  verify("hotelEditorCsrf"),

  wrapAsync(async (req, res) => {

    const fields = hotelFields(req.body);
    const now = new Date();

    if (req.file) {
      await HotelImage.init();
    }

    await mongoose.connection.transaction(
      async session => {

        const listing = new Listing({

          ...fields,

          owner: req.user._id,

          approvalStatus: "pending",

          approvalChangedBy: req.user._id,

          approvalChangedAt: now,

          approvalHistory: [{
            action: "submitted",
            status: "pending",
            actor: req.user._id,
            actorRole: req.user.role,
            at: now
          }],

          image: {
            url: "",
            filename: ""
          }

        });

        if (req.file) {

          listing.image = {
            url: `/hotel-images/${listing._id}`,
            filename: "managed-image"
          };

          await HotelImage.create(
            [{
              _id: listing._id,
              data: req.file.buffer,
              mimeType: req.file.mimetype
            }],
            { session }
          );

        }

        await listing.save({ session });

      }
    );

    req.flash("success", "Hotel submitted for approval");

    res.redirect(res.locals.managementBase);

  })
);

// Display edit form

router.get(
  "/:id/edit",
  canManageHotel,

  wrapAsync(async (req, res) => {

    const listing = await Listing.findOne({
      _id: req.params.id,
      ...hotelScope(req.user, true)
    }).lean();

    if (!listing) {
      throw new ExpressError(404, "Hotel not found");
    }

    res.render("admin/hotel-editor.ejs", {
      listing,
      csrfToken: token(req, "hotelEditorCsrf")
    });

  })
);

// Update existing hotel

router.post(
  "/:id/edit",
  canManageHotel,
  requireSameOriginListing,
  limitWrites,
  uploadPhoto,
  verify("hotelEditorCsrf"),

  wrapAsync(async (req, res) => {

    const fields = hotelFields(req.body);
    const now = new Date();

    const update = {
      $set: fields,
      $inc: {
        approvalVersion: 1
      }
    };

    if (req.user.role === "hotel_owner") {

      fields.approvalStatus = "pending";
      fields.approvalChangedBy = req.user._id;
      fields.approvalChangedAt = now;
      fields.approvalReason = "Hotel details updated";

      update.$push = {
        approvalHistory: {
          action: "resubmit",
          status: "pending",
          actor: req.user._id,
          actorRole: req.user.role,
          at: now
        }
      };

    }

    if (req.file) {

      await HotelImage.init();

      fields.image = {

        url: `/hotel-images/${req.params.id}`,

        filename: "managed-image"

      };

    }

    await mongoose.connection.transaction(
      async session => {

        const listing = await Listing.findOneAndUpdate(
          {
            _id: req.params.id,
            ...hotelScope(req.user, true)
          },
          update,
          {
            session,
            returnDocument: "after",
            runValidators: true
          }
        );

        if (!listing) {
          throw new ExpressError(404, "Hotel not found");
        }

        if (req.file) {

          await HotelImage.updateOne(
            { _id: listing._id },

            {
              $set: {
                data: req.file.buffer,
                mimeType: req.file.mimetype
              }
            },

            {
              upsert: true,
              session,
              runValidators: true
            }
          );

        }

      }
    );

    req.flash("success", "Hotel updated successfully");

    res.redirect(res.locals.managementBase);

  })
);

module.exports = router;
