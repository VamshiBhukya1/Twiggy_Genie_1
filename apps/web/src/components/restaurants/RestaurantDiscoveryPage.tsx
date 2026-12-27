import { useEffect, useState } from "react";
import type { Restaurant, RestaurantFacets } from "@twiggy/shared";
import { extractSearchCity, normalizeSearchQuery } from "@twiggy/shared";
import { getCustomerUser, refreshCustomerSession } from "../../services/apiClient";
import { getRestaurantFacets, searchRestaurants } from "../../services/restaurantApi";
import { RestaurantCard } from "./RestaurantCard";
import { RestaurantHeader } from "./RestaurantHeader";

const PAGE_SIZE = 5;
type DietFilter = "all" | "veg" | "nonveg";
type SortOrder = "recommended" | "rating" | "budget" | "name";

export function RestaurantDiscoveryPage() {
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [price, setPrice] = useState("");
  const [rating, setRating] = useState("");
  const [diet, setDiet] = useState<DietFilter>("all");
  const [openOnly, setOpenOnly] = useState(false);
  const [sort, setSort] = useState<SortOrder>("recommended");
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [profile, setProfile] = useState(getCustomerUser());
  const [results, setResults] = useState<Restaurant[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<RestaurantFacets>({
    cities: [],
    cuisines: [],
    price_bands: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void refreshCustomerSession()
      .then((user) => {
        if (active) setProfile(user);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getRestaurantFacets()
      .then((value) => {
        if (active) setFacets(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = q.trim();
    const requestedCity = extractSearchCity(query, facets.cities);
    const normalizedQuery = normalizeSearchQuery(query, facets.cities);
    const filters = {
      city: city || requestedCity,
      cuisine: cuisine || undefined,
      price_band: price ? Number(price) : undefined,
      min_rating: rating ? Number(rating) : undefined,
      vegetarian: diet === "all" ? undefined : diet === "veg",
      is_open: openOnly ? true : undefined,
      page,
      page_size: PAGE_SIZE,
    };
    void (async () => {
      let result = normalizedQuery
        ? await searchRestaurants({ ...filters, dish_query: normalizedQuery })
        : await searchRestaurants(filters);
      if (normalizedQuery && result.total === 0) {
        result = await searchRestaurants({ ...filters, q: normalizedQuery });
      }
      if (active) {
        const sorted = [...result.restaurants].sort((a, b) =>
          sort === "rating"
            ? b.rating - a.rating
            : sort === "budget"
              ? a.price_band - b.price_band
              : sort === "name"
                ? a.name.localeCompare(b.name)
                : 0,
        );
        setResults(sorted);
        setTotal(result.total);
        setLoading(false);
      }
    })().catch(() => {
      if (active) {
        setResults([]);
        setTotal(0);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [q, city, cuisine, price, rating, diet, openOnly, sort, page, profile]);

  useEffect(() => setPage(1), [q, city, cuisine, price, rating, diet, openOnly, sort]);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visible = results;
  const clearFilters = () => {
    setCity("");
    setCuisine("");
    setPrice("");
    setRating("");
    setDiet("all");
    setOpenOnly(false);
  };
  const hasFilters = Boolean(city || cuisine || price || rating || diet !== "all" || openOnly);

  return (
    <div className="restaurant-page">
      <RestaurantHeader activePage="restaurants" />
      <main>
        <section className="restaurant-discovery-hero">
          <div className="restaurant-page-container">
            <div className="restaurant-page-eyebrow">
              <span /> CURATED FOR YOUR CRAVINGS
            </div>
            <h1>Find your next favourite meal.</h1>
            <p>Explore restaurants and discover dishes you’ll love.</p>
            <div className="restaurant-search-card">
              <label className="restaurant-search-input">
                <span aria-hidden="true" className="search-symbol">
                  ⌕
                </span>
                <span className="visually-hidden">Search restaurants, dishes or cuisines</span>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search restaurants, dishes or cuisines..."
                />
                {q && (
                  <button
                    aria-label="Clear search"
                    className="search-clear"
                    onClick={() => setQ("")}
                    type="button"
                  >
                    ×
                  </button>
                )}
              </label>
              <button
                aria-expanded={filtersOpen}
                className={`mobile-filter-trigger${hasFilters ? " has-filters" : ""}`}
                onClick={() => setFiltersOpen(!filtersOpen)}
                type="button"
              >
                ⚙ Filters {hasFilters ? "·" : ""}
              </button>
              <div className={`restaurant-filter-panel${filtersOpen ? " is-open" : ""}`}>
                <label className="restaurant-filter-select">
                  <span>City</span>
                  <select value={city} onChange={(e) => setCity(e.target.value)}>
                    <option value="">All cities</option>
                    {facets.cities.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label className="restaurant-filter-select">
                  <span>Cuisine</span>
                  <select value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
                    <option value="">All cuisines</option>
                    {facets.cuisines.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label className="restaurant-filter-select">
                  <span>Maximum budget</span>
                  <select value={price} onChange={(e) => setPrice(e.target.value)}>
                    <option value="">Any price band</option>
                    {facets.price_bands.map((x) => (
                      <option key={x} value={x}>
                        {"₹".repeat(x)} · Band {x}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="restaurant-filter-select">
                  <span>Minimum rating</span>
                  <select value={rating} onChange={(e) => setRating(e.target.value)}>
                    <option value="">Any rating</option>
                    {[3, 3.5, 4, 4.5].map((x) => (
                      <option key={x} value={x}>
                        {x} and up
                      </option>
                    ))}
                  </select>
                </label>
                <label className="restaurant-filter-select">
                  <span>Menu</span>
                  <select value={diet} onChange={(e) => setDiet(e.target.value as DietFilter)}>
                    <option value="all">Any menu</option>
                    <option value="veg">Vegetarian</option>
                    <option value="nonveg">Non-vegetarian</option>
                  </select>
                </label>
                <label className="restaurant-filter-check">
                  <input
                    checked={openOnly}
                    onChange={(e) => setOpenOnly(e.target.checked)}
                    type="checkbox"
                  />
                  <span className="filter-checkbox" /> Open now
                </label>
                {hasFilters && (
                  <button className="clear-filters" onClick={clearFilters} type="button">
                    Clear all
                  </button>
                )}
              </div>
            </div>
            {hasFilters && (
              <div className="restaurant-filter-chips" aria-label="Selected filters">
                {city && (
                  <button onClick={() => setCity("")} type="button">
                    {city} ×
                  </button>
                )}
                {cuisine && (
                  <button onClick={() => setCuisine("")} type="button">
                    {cuisine} ×
                  </button>
                )}
                {price && (
                  <button onClick={() => setPrice("")} type="button">
                    Up to {"₹".repeat(Number(price))} ×
                  </button>
                )}
                {rating && (
                  <button onClick={() => setRating("")} type="button">
                    ★ {rating}+ ×
                  </button>
                )}
                {diet !== "all" && (
                  <button onClick={() => setDiet("all")} type="button">
                    {diet === "veg" ? "Vegetarian" : "Non-vegetarian"} ×
                  </button>
                )}
                {openOnly && (
                  <button onClick={() => setOpenOnly(false)} type="button">
                    Open now ×
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
        <section className="restaurant-results-section">
          <div className="restaurant-page-container">
            <div className="restaurant-results-heading">
              <div>
                <h2>Restaurants near you</h2>
                <p>
                  {total} {total === 1 ? "restaurant" : "restaurants"} found
                </p>
              </div>
              <label className="restaurant-sort">
                Sort by{" "}
                <select value={sort} onChange={(e) => setSort(e.target.value as SortOrder)}>
                  <option value="recommended">Recommended</option>
                  <option value="rating">Top rated</option>
                  <option value="budget">Budget</option>
                  <option value="name">Name</option>
                </select>
              </label>
            </div>
            {loading ? (
              <div className="restaurant-empty-state">
                <h3>Loading restaurants…</h3>
              </div>
            ) : visible.length ? (
              <div className="restaurant-grid">
                {visible.map((r) => (
                  <RestaurantCard key={r.id} restaurant={r} />
                ))}
              </div>
            ) : (
              <div className="restaurant-empty-state">
                <span aria-hidden="true">⌕</span>
                <h3>No matches found</h3>
                <p>
                  {q
                    ? `We couldn’t find restaurants or dishes matching “${q}”. Try another search.`
                    : "Try adjusting your filters to see more restaurants."}
                </p>
                {(hasFilters || q) && (
                  <button
                    className="button button-outline"
                    onClick={() => {
                      clearFilters();
                      setQ("");
                    }}
                    type="button"
                  >
                    Clear search and filters
                  </button>
                )}
              </div>
            )}
            {pageCount > 1 && (
              <nav aria-label="Restaurant result pages" className="restaurant-pagination">
                <button disabled={page === 1} onClick={() => setPage(page - 1)} type="button">
                  Previous
                </button>
                <span>
                  Page {page} of {pageCount}
                </span>
                <button
                  disabled={page === pageCount}
                  onClick={() => setPage(page + 1)}
                  type="button"
                >
                  Next
                </button>
              </nav>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
