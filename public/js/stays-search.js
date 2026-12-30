const destination = document.getElementById("destination");
const maxPrice = document.getElementById("max-price");
const sort = document.getElementById("sort");
const grid = document.getElementById("hotel-grid");
const cards = Array.from(grid.querySelectorAll(".hotel-card"));

function searchHotels() {
    const query = destination.value.trim().toLowerCase();
    const budget = maxPrice.value === ""
        ? Infinity
        : Number(maxPrice.value);

    const results = cards.filter(card => {
        const text = `${card.dataset.name} ${card.dataset.location}`.toLowerCase();

        return text.includes(query)
            && Number(card.dataset.price) <= budget;
    });

    if (sort.value === "low") {
        results.sort((a, b) =>
            Number(a.dataset.price) - Number(b.dataset.price)
        );
    }

    if (sort.value === "high") {
        results.sort((a, b) =>
            Number(b.dataset.price) - Number(a.dataset.price)
        );
    }

    cards.forEach(card => card.hidden = true);

    results.forEach(card => {
        card.hidden = false;
        grid.appendChild(card);
    });

    document.getElementById("result-count").textContent =
        `${results.length} properties found`;

    document.getElementById("empty-results").hidden =
        results.length !== 0;
}

document.getElementById("search-button")
    .addEventListener("click", searchHotels);

sort.addEventListener("change", searchHotels);

destination.addEventListener("keydown", event => {
    if (event.key === "Enter") searchHotels();
});

searchHotels();
