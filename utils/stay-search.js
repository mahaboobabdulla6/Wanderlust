const ExpressError = require("./ExpressError");

function parseSearch(query = {}) {

  function read(name, max = 100) {

    const value = query[name];

    if (value === undefined) {
      return "";
    }

    if (
      typeof value !== "string" ||
      value.length > max
    ) {
      throw new ExpressError(400, "Invalid search details");
    }

    return value.trim();
  }

  const destination = read("destination");
  const checkIn = read("checkIn", 10);
  const checkOut = read("checkOut", 10);

  const guestInput = read("guests", 2);
  const priceInput = read("maxPrice", 7);

  const guests = guestInput ? Number(guestInput) : 1;

  const maxPrice = priceInput
    ? Number(priceInput)
    : null;

  const sort = read("sort", 10) || "name";

  if (
    !Number.isInteger(guests) ||
    guests < 1 || guests > 12
  ) {
    throw new ExpressError(400, "Invalid guest count");
  }

  if (
    maxPrice !== null &&
    (
      !Number.isInteger(maxPrice) ||
      maxPrice < 1 ||
      maxPrice > 1000000
    )
  ) {
    throw new ExpressError(400, "Invalid price");
  }

  if (!["name", "low", "high"].includes(sort)) {
    throw new ExpressError(400, "Invalid sort option");
  }

  const today = new Date()
    .toISOString().slice(0, 10);

  let startDate = null;
  let endDate = null;

  function parseDate(value) {

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ExpressError(400, "Invalid search dates");
    }

    const date = new Date(value + "T00:00:00Z");

    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new ExpressError(400, "Invalid search dates");
    }

    return date;
  }

  if (checkIn || checkOut) {

    if (!checkIn || !checkOut) {
      throw new ExpressError(
        400, "Select both check-in and check-out"
      );
    }

    startDate = parseDate(checkIn);
    endDate = parseDate(checkOut);

    const nights =
      (endDate - startDate) / 86400000;

    if (
      checkIn < today ||
      nights < 1 ||
      nights > 30
    ) {
      throw new ExpressError(
        400, "Select a valid stay of 1 to 30 nights"
      );
    }

  }

  return {
    destination,
    checkIn,
    checkOut,
    guests,
    maxPrice,
    sort,
    today,
    startDate,
    endDate
  };

}

function roomFilter(listingIds, search) {

  const filter = {

    listing: { $in: listingIds },

    active: true,

    capacity: { $gte: search.guests }

  };

  if (search.maxPrice !== null) {
    filter.pricePerNight = {
      $lte: search.maxPrice
    };
  }

  if (search.startDate && search.endDate) {

    filter.reservations = {

      $not: {

        $elemMatch: {

          status: "confirmed",

          checkIn: { $lt: search.endDate },

          checkOut: { $gt: search.startDate }

        }

      }

    };

  }

  return filter;

}

function roomQuery(search) {

  const query = new URLSearchParams();

  if (search.checkIn) {
    query.set("checkIn", search.checkIn);
    query.set("checkOut", search.checkOut);
  }

  query.set("guests", String(search.guests));

  if (search.maxPrice !== null) {
    query.set("maxPrice", String(search.maxPrice));
  }

  return query.toString();

}

module.exports = {
  parseSearch,
  roomFilter,
  roomQuery
};
