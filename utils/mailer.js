const nodemailer = require("nodemailer");

function createTransport() {
  const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_USER,
    SMTP_PASS
  } = process.env;

  const port = Number(SMTP_PORT || 587);

  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    throw new Error("SMTP configuration missing");
  }

  if (![465, 587].includes(port)) {
    throw new Error("Invalid SMTP port");
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port === 587,

    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS
    },

    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
}

async function sendOtp(email, otp) {
  const transport = createTransport();

  try {
    const result = await transport.sendMail({
    from: {
      name: "Wanderlust",
      address: process.env.SMTP_USER
    },

    to: email,

    subject: "Your Wanderlust verification code",

    text:
      `Your Wanderlust verification code is ${otp}.\n\n` +
      "This code expires in ten minutes.\n" +
      "Never share this code with anyone.\n\n" +
      "If you did not request this code, ignore this email."
    });

    console.info("[OTP SMTP ACCEPTED]", JSON.stringify({
      time: new Date().toISOString(),
      messageId: result.messageId,
      acceptedCount: result.accepted.length,
      rejectedCount: result.rejected.length
    }));

    if (!result.accepted.length || result.rejected.length) {
      throw new Error("SMTP recipient not accepted");
    }
  } catch (err) {
    console.error("[OTP SMTP FAILED]", JSON.stringify({
      time: new Date().toISOString(),
      code: err.code || "SEND_FAILED",
      responseCode: err.responseCode || null
    }));
    throw err;
  }
}

module.exports = { createTransport, sendOtp };
