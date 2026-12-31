const crypto = require("crypto");

const Otp = require("../models/otp");
const AuthThrottle = require("../models/authThrottle");

const { sendOtp } = require("./mailer");

function digest(value) {
  return crypto
    .createHmac("sha256", process.env.SECRET)
    .update(value)
    .digest("hex");
}

async function rateLimit(key, max, seconds) {
  const now = Date.now();

  const bucket = Math.floor(
    now / (seconds * 1000)
  );

  const id = digest(`${key}:${bucket}`);

  const update = {
    $inc: { count: 1 },
    $setOnInsert: {
      expiresAt: new Date(
        (bucket + 2) * seconds * 1000
      )
    }
  };

  let result;

  try {
    result = await AuthThrottle.findOneAndUpdate(
      { _id: id },
      update,
      {
        upsert: true,
        returnDocument: "after",
        setDefaultsOnInsert: false
      }
    );
  } catch (err) {
    if (err.code !== 11000) throw err;

    result = await AuthThrottle.findOneAndUpdate(
      { _id: id },
      update,
      { returnDocument: "after" }
    );
  }

  return Boolean(result && result.count <= max);
}

async function issueOtp(user, purpose, ip) {

  if (!["login", "reset"].includes(purpose)) {
    throw new Error("Invalid OTP purpose");
  }

  const accountAllowed = await rateLimit(
    `otp-account:${user._id}`, 5, 3600
  );

  const ipAllowed = await rateLimit(
    `otp-ip:${ip}`, 30, 3600
  );

  if (!accountAllowed || !ipAllowed) {
    return null;
  }

  const code = crypto.randomInt(
    0, 1000000
  ).toString().padStart(6, "0");

  const nonce = crypto.randomBytes(32)
    .toString("hex");

  const id = `${user._id}:${purpose}`;

  const now = new Date();

  try {

    await Otp.findOneAndUpdate(
      {
        _id: id,
        nextSendAt: { $lte: now }
      },
      {
        $set: {
          user: user._id,
          purpose,
          nonce,
          digest: digest(`${id}:${nonce}:${code}`),
          authVersion: user.authVersion || 0,
          attemptsRemaining: 5,
          nextSendAt: new Date(Date.now() + 60000),
          expiresAt: new Date(Date.now() + 600000)
        }
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true
      }
    );

  } catch (err) {

    if (err.code === 11000) {
      return null;
    }

    throw err;
  }

  try {

    await sendOtp(user.email, code);

  } catch (err) {

    await Otp.deleteOne({
      _id: id,
      nonce
    });

    throw new Error("Email delivery unavailable");
  }

  return {
    id,
    nonce,
    purpose
  };
}

async function consumeOtp(challenge, code) {

  if (
    !challenge ||
    typeof code !== "string" ||
    !/^[0-9]{6}$/.test(code)
  ) {
    return null;
  }

  const record = await Otp.findOneAndUpdate(
    {
      _id: challenge.id,
      nonce: challenge.nonce,
      purpose: challenge.purpose,

      expiresAt: { $gt: new Date() },
      attemptsRemaining: { $gt: 0 }
    },
    {
      $inc: {
        attemptsRemaining: -1
      }
    },
    {
      returnDocument: "before"
    }
  );

  if (!record) {
    return null;
  }

  const provided = digest(
    `${record._id}:${record.nonce}:${code}`
  );

  const matches = crypto.timingSafeEqual(
    Buffer.from(provided, "hex"),
    Buffer.from(record.digest, "hex")
  );

  if (!matches) {
    return null;
  }

  const result = await Otp.deleteOne({
    _id: record._id,
    nonce: record.nonce,
    expiresAt: { $gt: new Date() }
  });

  if (!result.deletedCount) {
    return null;
  }

  return {
    userId: record.user,
    purpose: record.purpose,
    authVersion: record.authVersion
  };
}

module.exports = {
  issueOtp,
  consumeOtp,
  rateLimit
};
