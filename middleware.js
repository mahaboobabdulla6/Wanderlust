const Listing = require("./models/listing");
const ExpressError = require("./utils/ExpressError.js");
const { listingSchema, reviewSchema } = require("./schema.js");
const Review = require("./models/review");

module.exports.isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    req.session.redirectUrl = req.originalUrl;
    req.flash("error", "You must be logged in to create listing");
    return res.redirect("/login");
  }
  next();
};

module.exports.saveRedirectUrl = (req, res, next) => {
  if (req.session.redirectUrl) {
    res.locals.redirectUrl = req.session.redirectUrl;
  }
  next();
};

module.exports.isOwner = async (req, res, next) => {
  let { id } = req.params;
  let listing = await Listing.findById(id);
  if (!listing.owner.equals(res.locals.currUser._id)) {
    req.flash("error", "You are not the owner of this listing!");
    return res.redirect(`/listings/${id}`);
  }
  next();
};

// function validation
module.exports.validateListing = (req, res, next) => {
  let { error } = listingSchema.validate(req.body);

  if (error) {
    let errMsg = error.details.map((el) => el.message).join(",");
    throw new ExpressError(400, errMsg);
  } else {
    next();
  }
};

// function for review
module.exports.validateReview = (req, res, next) => {
  let { error } = reviewSchema.validate(req.body);

  if (error) {
    let errMsg = error.details.map((el) => el.message).join(",");
    throw new ExpressError(400, errMsg);
  } else {
    next();
  }
};

module.exports.isReviewAuthor = async (req, res, next) => {
  let { id, reviewId } = req.params;
  let review = await Review.findById(reviewId);
  if (!review.author.equals(res.locals.currUser._id)) {
    req.flash("error", "You are not the author of this review!");
    return res.redirect(`/listings/${id}`);
  }
  next();
};
module.exports.isAdmin =
  requireRoles("super_admin");

module.exports.isCustomer =
  requireRoles("customer");

module.exports.issueListingCsrf = (req, res, next) => {

  if (!req.session.listingCsrf) {
    req.session.listingCsrf =
      require("crypto").randomBytes(32).toString("hex");
  }

  res.locals.listingCsrfToken = req.session.listingCsrf;

  next();
};

module.exports.requireSameOriginListing = (req, res, next) => {

  if (req.get("Sec-Fetch-Site") !== "same-origin") {
    return res.status(403).send("Cross-origin upload blocked");
  }

  next();
};

module.exports.verifyListingCsrf = (req, res, next) => {

  if (
    !req.session.listingCsrf ||
    req.body?.listingCsrfToken !== req.session.listingCsrf
  ) {
    return res.status(403).send("Invalid property request");
  }

  delete req.body.listingCsrfToken;

  next();
};


function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.isAuthenticated()) {
      return res.redirect("/login");
    }

    if (req.user.accountStatus === "suspended") {
      return res.status(403).send("Account suspended");
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).send("Access denied");
    }

    next();
  };
}

module.exports.isSuperAdmin =
  requireRoles("super_admin");

module.exports.isApprovalAdmin =
  requireRoles("super_admin", "approval_admin");

module.exports.isHotelOwner =
  requireRoles("hotel_owner");

module.exports.isHotelManager =
  requireRoles("super_admin", "hotel_owner");


module.exports.canManageHotel = async (req, res, next) => {
  try {
    const mongoose = require("mongoose");
    const { hotelScope } = require("./utils/hotel-access");

    const id = req.params.listingId || req.params.id;

    if (!mongoose.isObjectIdOrHexString(id)) {
      return res.status(400).send("Invalid hotel ID");
    }

    const listing = await Listing.exists({
      _id: id,
      ...hotelScope(req.user, true)
    });

    if (!listing) {
      return res.status(404).send(
        "Hotel not found or unavailable for management"
      );
    }

    next();
  } catch (err) {
    next(err);
  }
};
