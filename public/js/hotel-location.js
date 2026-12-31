const locationButton = document.getElementById(
  "useHotelLocation"
);

const latitude = document.getElementById("latitude");

const longitude = document.getElementById("longitude");

const status = document.getElementById(
  "locationStatus"
);

const hotelForm = document.querySelector(
  ".hotel-editor form"
);

function hasLocation() {

  return latitude.value !== "" &&
         longitude.value !== "" &&
         Number.isFinite(Number(latitude.value)) &&
         Number.isFinite(Number(longitude.value)) &&
         Math.abs(Number(latitude.value)) <= 90 &&
         Math.abs(Number(longitude.value)) <= 180;

}

locationButton.addEventListener("click", () => {

  if (!window.isSecureContext || !navigator.geolocation) {

    status.textContent =
      "Location detection is unavailable. Use an HTTPS connection and a supported browser.";

    return;

  }

  locationButton.disabled = true;

  status.textContent = "Detecting hotel location...";

  navigator.geolocation.getCurrentPosition(

    position => {

      latitude.value = position.coords.latitude;
      longitude.value = position.coords.longitude;

      const accuracy = Math.round(position.coords.accuracy);

      status.textContent =
        "Location captured. Estimated accuracy: " +
        accuracy + " metres. Ensure this is your hotel location.";

      locationButton.disabled = false;

    },

    error => {

      locationButton.disabled = false;

      if (error.code === 1) {

        status.textContent =
          "Location permission denied. Allow location access and retry.";

      } else {

        status.textContent =
          "Location unavailable. Enable device location services and retry.";

      }

    },

    {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0
    }

  );

});

hotelForm.addEventListener("submit", event => {

  if (!hasLocation()) {

    event.preventDefault();

    status.textContent =
      "Please capture the hotel location before submitting.";

    locationButton.focus();

  }

});
