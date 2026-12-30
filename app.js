if (process.env.NODE_ENV !== "production") {
  require("dotenv").config();
}

const express = require("express");
const app = express();
const mongoose = require("mongoose");
const path = require("path");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");
const ExpressError = require("./utils/ExpressError.js");

const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const flash = require("connect-flash");

const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");

const listingRouter = require("./routes/listing.js");
const reviewRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");

const dbUrl = process.env.ATLASDB_URL;

if (!dbUrl || !process.env.SECRET) {
  throw new Error("Required environment variables are missing");
}

if (process.env.WANDERLUST_DEV_PREVIEW === "1") {

  const database = new URL(dbUrl);

  if (
    database.username !== "wanderlust_dev_user" ||
    database.hostname !== "woderlust.tmzdgn3.mongodb.net" ||
    database.pathname !== "/wanderlust_hotel_dev"
  ) {
    throw new Error("Development database required");
  }
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true }));
app.use(methodOverride("_method"));
app.engine("ejs", ejsMate);
app.use(express.static(path.join(__dirname, "public")));

const store = MongoStore.create({
  mongoUrl: dbUrl,
  crypto: {
    secret: process.env.SECRET,
  },
  touchAfter: 24 * 3600,
});

store.on("error", (err) => {
  console.error("Error in MONGO SESSION STORE:", err.message);
});

const sessionOptions = {
  name: process.env.SESSION_COOKIE_NAME || "wanderlust.sid",
  store,
  secret: process.env.SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: "lax",
  },
};

app.use(session(sessionOptions));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());

app.use((req, res, next) => {

  const privatePage =
    /^\/(admin|management|approval)(\/|$)/.test(req.path) ||
    [
      "/login",
      "/signup",
      "/owner/signup",
      "/verify-otp",
      "/forgot-password",
      "/reset-password",
      "/logout"
    ].includes(req.path);

  if (req.isAuthenticated() || privatePage) {
    res.set("Cache-Control", "no-store");
  }

  next();
});



app.use((req, res, next) => {

  if (
    req.isAuthenticated() &&
    req.session.authVersion !==
      (req.user.authVersion || 0)
  ) {
    return req.session.destroy(err => {
      if (err) return next(err);

      res.clearCookie(process.env.SESSION_COOKIE_NAME || "wanderlust.sid");
      res.redirect("/login");
    });
  }

  next();
});



passport.use(new LocalStrategy(User.authenticate()));

passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use((req, res, next) => {
  res.locals.success = req.flash("success");
  res.locals.error = req.flash("error");
  res.locals.currUser = req.user;

  if (
    req.user?.accountStatus === "suspended" &&
    req.path !== "/logout"
  ) {
    return res.status(403).send("Account suspended");
  }
  next();
});

// Customer hotel booking interface
app.get("/", (req, res) => {
  res.redirect("/stays");
});

app.use("/stays", require("./routes/stays"));
app.use("/stays", require("./routes/bookings"));

// Protected admin management interface
app.use("/approval", require("./routes/approval"));
app.use("/admin/access", require("./routes/access"));
app.use("/hotel-images", require("./routes/hotel-images"));
app.use("/admin/hotels", require("./routes/hotel-management"));
app.use("/management/hotels", require("./routes/hotel-management"));

app.use("/admin", require("./routes/admin"));
app.use("/management", require("./routes/admin"));

// Existing application route
app.use("/listings", listingRouter);
app.use("/listings/:id/reviews", reviewRouter);
app.use("/", userRouter);

app.use((req, res, next) => {
  next(new ExpressError(404, "Page not found!"));
});

app.use((err, req, res, next) => {
  console.error("Application error:", err.message);

  const {
    statusCode = 500,
    message = "Something went wrong",
  } = err;

  res.status(statusCode).render("error.ejs", {
    message: statusCode >= 500
      ? "Something went wrong"
      : message,
  });
});

async function main() {
  try {
    await mongoose.connect(dbUrl);

    console.log("connected to DB");

    app.listen(8080, "0.0.0.0", () => {
      console.log("app is listening to 8080 port");
    });

  } catch (err) {
    console.error("Database connection failed:", err.message);
    process.exit(1);
  }
}

main();
