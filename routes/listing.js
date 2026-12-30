const express = require("express");
const router = express.Router();

const wrapAsync = require("../utils/wrapAsync");

const {
  isAdmin,
  issueListingCsrf,
  requireSameOriginListing,
  verifyListingCsrf,
  validateListing,
} = require("../middleware.js");

const listingController = require("../controllers/listings.js");

const multer = require("multer");
const { storage } = require("../cloudConfig.js");

const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },

  fileFilter(req, file, cb) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
    ];

    if (allowedTypes.includes(file.mimetype)) {
      return cb(null, true);
    }

    cb(new Error("Only JPG, JPEG and PNG images are allowed"));
  },
});

router
  .route("/")
  .get(wrapAsync(listingController.index))
  .post(
    isAdmin,
    requireSameOriginListing,
    upload.single("listing[image]"),
    verifyListingCsrf,
    validateListing,
    wrapAsync(listingController.createListing)
  );

router.get(
  "/new",
  isAdmin,
  issueListingCsrf,
  listingController.renderNewForm
);

router
  .route("/:id")
  .get(wrapAsync(listingController.showListing))
  .put(
    isAdmin,
    requireSameOriginListing,
    upload.single("listing[image]"),
    verifyListingCsrf,
    validateListing,
    wrapAsync(listingController.updateListing)
  )
  .delete(
    isAdmin,
    (req, res) => {
      res.status(409).send(
        "Hotel deletion is disabled until safe archival is implemented"
      );
    }
  );

router.get(
  "/:id/edit",
  isAdmin,
  issueListingCsrf,
  wrapAsync(listingController.renderEditForm)
);

module.exports = router;
