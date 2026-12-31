const express = require("express");
const passport = require("passport");
const Joi = require("joi");

const router = express.Router();

const User = require("../models/user");
const wrapAsync = require("../utils/wrapAsync");

const { token, verify } = require("../utils/csrf");

const {
  issueOtp,
  consumeOtp,
  rateLimit
} = require("../utils/otp");

const {
  dashboardFor,
  regenerate,
  completeLogin
} = require("../controllers/users");

const authCsrf = verify("authCsrf");

const registrationSchema = Joi.object({
  username: Joi.string()
    .pattern(/^[a-zA-Z0-9_.-]{3,40}$/)
    .required(),

  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(254)
    .required(),

  password: Joi.string()
    .min(12)
    .max(128)
    .required()
});

function renderAuth(mode) {
  return (req, res) => {
    res.render("users/auth.ejs", {
      mode,
      csrfToken: token(req, "authCsrf")
    });
  };
}

function guestOnly(req, res, next) {
  if (req.isAuthenticated()) {
    return res.redirect(
      dashboardFor(req.user) || "/stays"
    );
  }

  next();
}

async function beginChallenge(req, user, purpose) {

  await regenerate(req);

  req.session.pendingOtp = {
    userId: user ? String(user._id) : null,
    authVersion: user ? (user.authVersion || 0) : null,
    purpose,
    expiresAt: Date.now() + 900000,
    challenge: null
  };

  if (user) {
    try {
      req.session.pendingOtp.challenge =
        await issueOtp(user, purpose, req.ip);
    } catch {
      // Do not expose SMTP credentials or provider errors.
    }
  }
}

function register(role) {

  return wrapAsync(async (req, res) => {

    if (!await rateLimit(
      `signup:${req.ip}`, 10, 3600
    )) {
      return res.status(429).send("Try again later");
    }

    const { value, error } =
      registrationSchema.validate({
        username: req.body.username,
        email: req.body.email,
        password: req.body.password
      });

    if (error) {
      return res.status(400).send(
        "Check your username, email and password"
      );
    }

    let user;

    try {

      user = await User.register(
        new User({
          username: value.username,
          email: value.email,

          role,
          accountStatus: "active",
          emailVerified: false,
          authVersion: 0
        }),
        value.password
      );

    } catch {
      return res.status(409).send(
        "Account could not be created. Try login or password recovery."
      );
    }

    await beginChallenge(req, user, "login");

    req.flash(
      "success",
      "Check your email for a verification code. You may resend if needed."
    );

    res.redirect("/verify-otp");

  });
}

// Customer registration
router.get(
  "/signup",
  guestOnly,
  renderAuth("customer")
);

router.post(
  "/signup",
  guestOnly,
  authCsrf,
  register("customer")
);

// Hotel owner registration
router.get(
  "/owner/signup",
  guestOnly,
  renderAuth("owner")
);

router.post(
  "/owner/signup",
  guestOnly,
  authCsrf,
  register("hotel_owner")
);

// Login
router.get(
  "/login",
  guestOnly,
  renderAuth("login")
);

router.post(
  "/login",
  guestOnly,
  authCsrf,
  wrapAsync(async (req, res, next) => {

    const identifier = typeof req.body.username === "string"
      ? req.body.username.trim()
      : "";

    const password = req.body.password;

    if (
      !identifier ||
      identifier.length > 254 ||
      typeof password !== "string" ||
      !password ||
      password.length > 128
    ) {
      return res.status(400).send("Invalid login details");
    }

    if (!await rateLimit(
      `login-ip:${req.ip}`, 80, 600
    )) {
      return res.status(429).send("Try again later");
    }

    const isEmail = identifier.includes("@");

    const account = await User.findOne(
      isEmail
        ? { email: identifier.toLowerCase() }
        : { username: identifier }
    ).select("_id username");

    const loginKey = account
      ? String(account._id)
      : `unknown:${identifier.toLowerCase()}`;

    if (!await rateLimit(
      `login-user:${loginKey}`, 10, 600
    )) {
      return res.status(429).send("Try again later");
    }

    if (!account) {
      req.flash("error", "Login failed");
      return res.redirect("/login");
    }

    req.body.username = account.username;

    const user = await new Promise(
      (resolve, reject) => {

        passport.authenticate(
          "local",
          (err, authenticatedUser) => {
            if (err) return reject(err);
            resolve(authenticatedUser);
          }
        )(req, res, next);

      }
    );

    if (
      !user ||
      !dashboardFor(user) ||
      user.accountStatus === "suspended"
    ) {
      req.flash("error", "Login failed");
      return res.redirect("/login");
    }

    // Password is correct, but user is not logged in yet.
    await beginChallenge(req, user, "login");

    req.flash(
      "success",
      "Check your email for your verification code."
    );

    res.redirect("/verify-otp");

  })
);

// OTP verification page
router.get(
  "/verify-otp",
  guestOnly,
  (req, res, next) => {
    if (
      !req.session.pendingOtp ||
      req.session.pendingOtp.expiresAt < Date.now()
    ) {
      return res.redirect("/login");
    }

    next();
  },
  renderAuth("otp")
);

// Verify OTP
router.post(
  "/verify-otp",
  guestOnly,
  authCsrf,
  wrapAsync(async (req, res) => {

    const pending = req.session.pendingOtp;

    if (
      !pending ||
      pending.expiresAt < Date.now()
    ) {
      return res.redirect("/login");
    }

    const result = await consumeOtp(
      pending.challenge,
      req.body.otp
    );

    if (
      !result ||
      String(result.userId) !== pending.userId ||
      result.authVersion !== pending.authVersion ||
      result.purpose !== pending.purpose
    ) {
      req.flash("error", "Invalid or expired OTP");
      return res.redirect("/verify-otp");
    }

    const user = await User.findOne({
      _id: result.userId,
      authVersion: result.authVersion,
      accountStatus: { $ne: "suspended" }
    });

    if (!user || !dashboardFor(user)) {
      await regenerate(req);
      return res.redirect("/login");
    }

    if (result.purpose === "reset") {

      if (!["customer", "hotel_owner"]
        .includes(user.role)) {
        return res.status(403).send("Access denied");
      }

      await regenerate(req);

      req.session.resetGrant = {
        userId: String(user._id),
        authVersion: user.authVersion,
        expiresAt: Date.now() + 300000
      };

      return res.redirect("/reset-password");
    }

    await User.updateOne(
      {
        _id: user._id,
        authVersion: result.authVersion,
        accountStatus: { $ne: "suspended" }
      },
      {
        $set: { emailVerified: true }
      }
    );

    await completeLogin(req, user);

    req.flash("success", "Welcome to Wanderlust");

    res.redirect(dashboardFor(user));

  })
);

// Resend OTP
router.post(
  "/otp/resend",
  guestOnly,
  authCsrf,
  wrapAsync(async (req, res) => {

    const pending = req.session.pendingOtp;

    if (
      !pending ||
      pending.expiresAt < Date.now()
    ) {
      return res.redirect("/login");
    }

    if (pending.userId) {

      const user = await User.findOne({
        _id: pending.userId,
        authVersion: pending.authVersion,
        accountStatus: { $ne: "suspended" }
      });

      if (user) {

        try {

          const challenge = await issueOtp(
            user,
            pending.purpose,
            req.ip
          );

          if (challenge) {
            pending.challenge = challenge;
          }

        } catch {
          // Keep provider errors private.
        }

      }
    }

    req.flash(
      "success",
      "If eligible, a new code will be sent. Wait at least 60 seconds between requests."
    );

    res.redirect("/verify-otp");

  })
);

// Forgot password
router.get(
  "/forgot-password",
  guestOnly,
  renderAuth("forgot")
);

router.post(
  "/forgot-password",
  guestOnly,
  authCsrf,
  wrapAsync(async (req, res) => {

    const email = typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";

    if (!email || email.length > 254) {
      return res.status(400).send("Invalid email");
    }

    if (
      !await rateLimit(
        `reset-ip:${req.ip}`, 10, 3600
      ) ||
      !await rateLimit(
        `reset-email:${email}`, 5, 3600
      )
    ) {
      return res.status(429).send("Try again later");
    }

    const user = await User.findOne({
      email,
      role: { $in: ["customer", "hotel_owner"] },
      accountStatus: { $ne: "suspended" }
    });

    await beginChallenge(req, user, "reset");

    req.flash(
      "success",
      "If the account is eligible, an OTP will be sent."
    );

    res.redirect("/verify-otp");

  })
);

// Reset password
router.get(
  "/reset-password",
  guestOnly,
  (req, res, next) => {
    if (
      !req.session.resetGrant ||
      req.session.resetGrant.expiresAt < Date.now()
    ) {
      return res.redirect("/forgot-password");
    }

    next();
  },
  renderAuth("reset")
);

router.post(
  "/reset-password",
  guestOnly,
  authCsrf,
  wrapAsync(async (req, res) => {

    const grant = req.session.resetGrant;
    const password = req.body.password;

    if (
      !grant ||
      grant.expiresAt < Date.now()
    ) {
      return res.redirect("/forgot-password");
    }

    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    ) {
      return res.status(400).send(
        "Password must contain 12 to 128 characters"
      );
    }

    const filter = {
      _id: grant.userId,
      authVersion: grant.authVersion,
      accountStatus: { $ne: "suspended" },
      role: { $in: ["customer", "hotel_owner"] }
    };

    const user = await User.findOne(filter);

    if (!user) {
      return res.status(403).send("Invalid reset request");
    }

    await user.setPassword(password);

    const result = await User.updateOne(
      filter,
      {
        $set: {
          hash: user.hash,
          salt: user.salt,
          emailVerified: true
        },

        $inc: {
          authVersion: 1
        }
      }
    );

    if (!result.modifiedCount) {
      return res.status(409).send("Reset request expired");
    }

    await regenerate(req);

    req.flash("success", "Password reset successfully");

    res.redirect("/login");

  })
);

// Logout confirmation
router.get("/logout", renderAuth("logout"));

router.post(
  "/logout",
  authCsrf,
  (req, res, next) => {

    req.logout(err => {
      if (err) return next(err);

      req.session.destroy(err => {
        if (err) return next(err);

        res.clearCookie(process.env.SESSION_COOKIE_NAME || "wanderlust.sid");
        res.redirect("/stays");
      });
    });

  }
);

module.exports = router;
