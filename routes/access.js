const express = require("express");
const mongoose = require("mongoose");
const Joi = require("joi");

const router = express.Router();

const User = require("../models/user");
const wrapAsync = require("../utils/wrapAsync");
const { isSuperAdmin } = require("../middleware");
const { token, verify } = require("../utils/csrf");

router.use(isSuperAdmin);

router.get("/", wrapAsync(async (req, res) => {

  const users = await User.find({
    role: {
      $in: [
        "customer",
        "hotel_owner",
        "approval_admin"
      ]
    }
  })
    .select(
      "username email role accountStatus accessHistory"
    )
    .populate("accessHistory.actor", "username")
    .lean();

  res.render("access/index.ejs", {
    users,
    csrfToken: token(req, "accessCsrf")
  });

}));

router.post(
  "/create",
  verify("accessCsrf"),
  wrapAsync(async (req, res) => {

    const schema = Joi.object({
      username: Joi.string()
        .pattern(/^[a-zA-Z0-9_.-]{3,40}$/)
        .required(),

      email: Joi.string()
        .email({ tlds: { allow: false } })
        .max(254)
        .required(),

      password: Joi.string()
        .min(12)
        .max(128)
        .required()
    });

    const { value, error } = schema.validate({
      username: req.body.username,
      email: req.body.email,
      password: req.body.password
    });

    if (error) {
      return res.status(400).send(
        "Invalid account details"
      );
    }

    try {

      await User.register(
        new User({
          username: value.username,
          email: value.email,

          role: "approval_admin",
          accountStatus: "active",

          accessHistory: [{
            action: "approval_access_granted",
            actor: req.user._id,
            at: new Date()
          }]
        }),
        value.password
      );

      req.flash("success", "Approval Admin created");

      res.redirect("/admin/access");

    } catch (err) {
      res.status(409).send(
        "Account creation failed. Check username."
      );
    }

  })
);

router.post(
  "/:id/status",
  verify("accessCsrf"),
  wrapAsync(async (req, res) => {

    const { id } = req.params;
    const { status } = req.body;

    if (
      !mongoose.isObjectIdOrHexString(id) ||
      !["active", "suspended"].includes(status)
    ) {
      return res.status(400).send(
        "Invalid account request"
      );
    }

    const result = await User.updateOne(
      {
        _id: id,
        role: {
          $in: [
            "approval_admin",
            "hotel_owner",
            "customer"
          ]
        }
      },
      {
        $set: {
          accountStatus: status
        },

        $inc: {
          authVersion: 1
        },

        $push: {
          accessHistory: {
            action: status === "active"
              ? "access_enabled"
              : "access_suspended",

            actor: req.user._id,
            at: new Date()
          }
        }
      },
      { runValidators: true }
    );

    if (!result.matchedCount) {
      return res.status(404).send("Account not found");
    }

    res.redirect("/admin/access");

  })
);

module.exports = router;
