const express = require("express");
const router = express.Router();

const wrapAsync = require("../utils/wrapAsync");
const listingController = require("../controllers/listings");

const {
  isHotelManager,
  canManageHotel
} = require("../middleware");

function managementBase(user) {
  return user.role === "super_admin"
    ? "/admin"
    : "/management";
}

router.get(
  "/",
  wrapAsync(listingController.index)
);

router.get(
  "/new",
  isHotelManager,
  (req, res) => {
    res.redirect(
      managementBase(req.user) + "/hotels/new"
    );
  }
);

router.get(
  "/:id/edit",
  isHotelManager,
  canManageHotel,
  (req, res) => {
    res.redirect(
      managementBase(req.user) +
      "/hotels/" + req.params.id + "/edit"
    );
  }
);

router.get(
  "/:id",
  wrapAsync(listingController.showListing)
);

router.post(
  "/",
  isHotelManager,
  (req, res) => {
    res.status(409).send(
      "Use the hotel management portal to create hotels"
    );
  }
);

router.put(
  "/:id",
  isHotelManager,
  (req, res) => {
    res.status(409).send(
      "Use the hotel management portal to edit hotels"
    );
  }
);

router.delete(
  "/:id",
  isHotelManager,
  (req, res) => {
    res.status(409).send(
      "Hotel removal requires Super Admin archival"
    );
  }
);

module.exports = router;
