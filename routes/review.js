const express = require("express");

const router = express.Router({ mergeParams: true });

const wrapAsync = require("../utils/wrapAsync");
const { isCustomer, validateReview } = require("../middleware");
const { verify } = require("../utils/csrf");

const reviewController = require("../controllers/reviews");

router.use(isCustomer);

router.post(
  "/",
  verify("reviewCsrf"),

  (req, res, next) => {
    delete req.body.csrfToken;
    next();
  },

  validateReview,
  wrapAsync(reviewController.createReview)
);

router.delete(
  "/:reviewId",
  verify("reviewCsrf"),
  wrapAsync(reviewController.destroyReview)
);

module.exports = router;
