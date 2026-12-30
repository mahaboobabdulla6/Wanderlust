const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

const Listing = require("../models/listing");
const wrapAsync = require("../utils/wrapAsync");
const { isApprovalAdmin } = require("../middleware");
const { token, verify } = require("../utils/csrf");

router.use(isApprovalAdmin);

router.get("/", wrapAsync(async (req, res) => {
  const filter = req.user.role === "super_admin"
    ? {}
    : {
        approvalStatus: {
          $in: ["pending", "approved", "rejected"]
        }
      };

  const listings = await Listing.find(filter)
    .populate("owner", "username")
    .populate("approvalHistory.actor", "username")
    .sort({ _id: -1 })
    .lean();

  res.render("approval/index.ejs", {
    listings,
    csrfToken: token(req, "approvalCsrf")
  });
}));

router.post(
  "/hotels/:id",
  verify("approvalCsrf"),
  wrapAsync(async (req, res) => {

    const { id } = req.params;
    const { action } = req.body;

    const reason =
      typeof req.body.reason === "string"
        ? req.body.reason.trim()
        : "";

    if (!mongoose.isObjectIdOrHexString(id)) {
      return res.status(400).send("Invalid hotel ID");
    }

    const transitions = {
      approve: {
        from: ["pending"],
        to: "approved"
      },

      reject: {
        from: ["pending"],
        to: "rejected"
      },

      suspend: {
        from: ["pending", "approved", "rejected"],
        to: "suspended",
        superOnly: true
      },

      archive: {
        from: [
          "pending",
          "approved",
          "rejected",
          "suspended"
        ],
        to: "archived",
        superOnly: true
      },

      restore: {
        from: ["suspended", "archived", "rejected"],
        to: "pending",
        superOnly: true
      }
    };

    if (
      typeof action !== "string" ||
      !Object.hasOwn(transitions, action)
    ) {
      return res.status(400).send("Invalid action");
    }

    const transition = transitions[action];

    if (
      transition.superOnly &&
      req.user.role !== "super_admin"
    ) {
      return res.status(403).send(
        "Super Admin access required"
      );
    }

    if (
      reason.length > 1000 ||
      (
        ["reject", "suspend", "archive"].includes(action)
        && !reason
      )
    ) {
      return res.status(400).send(
        "Please provide a valid reason"
      );
    }

    const rawVersion = req.body.approvalVersion;

    if (
      typeof rawVersion !== "string" ||
      !/^[0-9]{1,12}$/.test(rawVersion)
    ) {
      return res.status(400).send("Invalid approval version");
    }

    const version = Number(rawVersion);

    const versionFilter = version === 0
      ? {
          $or: [
            { approvalVersion: 0 },
            { approvalVersion: { $exists: false } }
          ]
        }
      : { approvalVersion: version };

    const now = new Date();

    const result = await Listing.updateOne(
      {
        _id: id,
        ...versionFilter,
        approvalStatus: {
          $in: transition.from
        }
      },
      {
        $set: {
          approvalStatus: transition.to,
          approvalChangedBy: req.user._id,
          approvalChangedAt: now,
          approvalReason: reason
        },

        $inc: {
          approvalVersion: 1
        },

        $push: {
          approvalHistory: {
            action,
            status: transition.to,
            actor: req.user._id,
            actorRole: req.user.role,
            reason,
            at: now
          }
        }
      },
      { runValidators: true }
    );

    if (!result.modifiedCount) {
      return res.status(409).send(
        "Hotel status changed or action not allowed"
      );
    }

    req.flash("success", "Hotel status updated");

    res.redirect("/approval");

  })
);

module.exports = router;
