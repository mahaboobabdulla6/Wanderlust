document.querySelectorAll("[data-date-search]")
  .forEach(form => {

    const checkIn = form.querySelector('[name="checkIn"]');
    const checkOut = form.querySelector('[name="checkOut"]');

    if (!checkIn || !checkOut) return;

    const booking = form.hasAttribute("data-booking-form");

    const estimate = form.querySelector(".booking-estimate");

    function updateDates() {

      checkIn.required = booking || Boolean(checkOut.value);
      checkOut.required = booking || Boolean(checkIn.value);

      checkOut.min = checkIn.min;

      if (checkIn.value) {

        const nextDay = new Date(
          checkIn.value + "T00:00:00Z"
        );

        nextDay.setUTCDate(nextDay.getUTCDate() + 1);

        checkOut.min = nextDay.toISOString().slice(0, 10);

      }

      const invalid =
        checkIn.value &&
        checkOut.value &&
        checkOut.value <= checkIn.value;

      checkOut.setCustomValidity(
        invalid ? "Check-out must be after check-in" : ""
      );

      if (!estimate) return;

      if (checkIn.value && checkOut.value && !invalid) {

        const nights = (
          new Date(checkOut.value + "T00:00:00Z") -
          new Date(checkIn.value + "T00:00:00Z")
        ) / 86400000;

        const price = Number(form.dataset.nightlyPrice);

        if (nights >= 1 && nights <= 30) {

          const amount = new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 0
          }).format(nights * price);

          estimate.textContent =
            nights + " night(s) — Estimated total " + amount;

          return;

        }

      }

      estimate.textContent =
        "Select a valid stay of 1 to 30 nights.";

    }

    checkIn.addEventListener("change", updateDates);
    checkOut.addEventListener("change", updateDates);

    updateDates();

  });
