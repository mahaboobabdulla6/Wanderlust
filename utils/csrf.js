const crypto = require("crypto");

function token(req, key) {
  if (!req.session[key]) {
    req.session[key] =
      crypto.randomBytes(32).toString("hex");
  }

  return req.session[key];
}

function verify(key) {
  return (req, res, next) => {
    const expected = req.session[key];
    const submitted = req.body?.csrfToken;

    if (
      typeof expected !== "string" ||
      typeof submitted !== "string" ||
      !/^[a-f0-9]{64}$/.test(expected) ||
      !/^[a-f0-9]{64}$/.test(submitted) ||
      !crypto.timingSafeEqual(
        Buffer.from(expected, "hex"),
        Buffer.from(submitted, "hex")
      )
    ) {
      return res.status(403).send("Invalid request token");
    }

    next();
  };
}

module.exports = { token, verify };
