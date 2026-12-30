const Listing = require("../models/listing");
const { hotelScope } = require("../utils/hotel-access");
const mbxGeocoding = require("@mapbox/mapbox-sdk/services/geocoding");
const mapToken = process.env.MAP_TOKEN;
const geocodingClient = mapToken
  ? mbxGeocoding({ accessToken: mapToken })
  : null;

module.exports.index = async (req, res) => {
  const allListings = await Listing.find({ approvalStatus: "approved" });
  res.render("listings/index.ejs", { allListings });
};

module.exports.renderNewForm = (req, res) => {
  res.render("listings/new.ejs");
};

module.exports.showListing = async (req, res) => {
  let { id } = req.params;
  const listing = await Listing.findOne({
    _id: id,
    approvalStatus: "approved"
  })
    .populate({
      path: "reviews",
      populate: {
        path: "author", select: "username",
      },
    })
    .populate("owner", "username");
  if (!listing) {
    req.flash("error", "Listing you requested for does not exist!");
    return res.redirect("/listings");
  }
  res.render("listings/show.ejs", {
    listing,
    reviewCsrfToken:
      require("../utils/csrf").token(req, "reviewCsrf")
  });
};

module.exports.createListing = async (req, res, next) => {
  let response = await geocodingClient
    .forwardGeocode({
      query: req.body.listing.location,
      limit: 1,
    })
    .send();

  let url = req.file.path;
  let filename = req.file.filename;

  const newListing = new Listing(req.body.listing);
  newListing.owner = req.user._id;
  newListing.approvalStatus = "pending";
  newListing.image = { url, filename };

  newListing.geometry = response.body.features[0].geometry;
  let savedListing = await newListing.save();
  req.flash("success", "Hotel submitted for approval");
  res.redirect(
    req.user.role === "super_admin"
      ? "/admin" : "/management"
  );
};

module.exports.renderEditForm = async (req, res) => {
  let { id } = req.params;
  const listing = await Listing.findOne({
    _id: id,
    ...hotelScope(req.user, true)
  });
  if (!listing) {
    req.flash("error", "Listing you requested for does not exist!");
    return res.redirect("/listings");
  }
  let originalImageUrl = listing.image?.url || "";
  originalImageUrl = originalImageUrl.replace("/upload", "/upload/w_250");
  res.render("listings/edit.ejs", { listing, originalImageUrl });
};

module.exports.updateListing = async (req, res) => {
  const { id } = req.params;

  const {
    title, description, location,
    country, price, category
  } = req.body.listing;

  const fields = {
    title, description, location,
    country, price, category
  };

  if (req.file) {
    fields.image = {
      url: req.file.path,
      filename: req.file.filename
    };
  }

  if (req.user.role === "hotel_owner") {
    fields.approvalStatus = "pending";
    fields.approvalChangedBy = req.user._id;
    fields.approvalChangedAt = new Date();
    fields.approvalReason = "Hotel details updated";
  }

  const listing = await Listing.findOneAndUpdate(
    {
      _id: id,
      ...hotelScope(req.user, true)
    },
    { $set: fields },
    {
      returnDocument: "after",
      runValidators: true
    }
  );

  if (!listing) {
    return res.status(404).send("Hotel not found");
  }

  req.flash("success", "Hotel updated successfully");

  res.redirect(
    req.user.role === "super_admin"
      ? "/admin" : "/management"
  );
};

module.exports.destroyListing = async (req, res) => {
  let { id } = req.params;
  let deletedListing = await Listing.findByIdAndDelete(id);
  console.log(deletedListing);
  req.flash("success", "Listing Delete!");
  res.redirect("/listings");
};
