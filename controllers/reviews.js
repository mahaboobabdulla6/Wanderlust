const mongoose = require("mongoose");

const Listing = require("../models/listing");
const Review = require("../models/review");
const ExpressError = require("../utils/ExpressError");

module.exports.createReview = async (req, res) => {

  const { id } = req.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    throw new ExpressError(400, "Invalid hotel ID");
  }

  const comment = req.body.review.comment.trim();
  const rating = Number(req.body.review.rating);

  if (!comment || comment.length > 2000) {
    throw new ExpressError(400, "Invalid review comment");
  }

  await mongoose.connection.transaction(async session => {

    const reviews = await Review.create(
      [{
        comment,
        rating,
        author: req.user._id
      }],
      { session }
    );

    const result = await Listing.updateOne(
      {
        _id: id,
        approvalStatus: "approved"
      },
      {
        $push: {
          reviews: reviews[0]._id
        }
      },
      { session }
    );

    if (!result.modifiedCount) {
      throw new ExpressError(404, "Hotel unavailable");
    }

  });

  req.flash("success", "Review submitted");
  res.redirect(`/listings/${id}`);

};

module.exports.destroyReview = async (req, res) => {

  const { id, reviewId } = req.params;

  if (
    !mongoose.isObjectIdOrHexString(id) ||
    !mongoose.isObjectIdOrHexString(reviewId)
  ) {
    throw new ExpressError(400, "Invalid request");
  }

  await mongoose.connection.transaction(async session => {

    const review = await Review.findOne({
      _id: reviewId,
      author: req.user._id
    }).session(session);

    if (!review) {
      throw new ExpressError(404, "Review not found");
    }

    const result = await Listing.updateOne(
      {
        _id: id,
        approvalStatus: "approved",
        reviews: reviewId
      },
      {
        $pull: {
          reviews: reviewId
        }
      },
      { session }
    );

    if (!result.modifiedCount) {
      throw new ExpressError(404, "Review not found");
    }

    await Review.deleteOne(
      {
        _id: reviewId,
        author: req.user._id
      },
      { session }
    );

  });

  req.flash("success", "Review deleted");
  res.redirect(`/listings/${id}`);

};
