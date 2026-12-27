import { useEffect, useState, type FormEvent } from "react";
import type { Dish, MenuSearchFilters, Restaurant } from "@twiggy/shared";
import { getLocalMenu, getLocalRestaurant } from "../../services/localDataset";
import { ChatIcon } from "../chat/ChatIcon";
import { DishCard } from "./DishCard";
import { RestaurantHeader } from "./RestaurantHeader";
import { RestaurantImage } from "./RestaurantImage";
import { getRestaurantImage } from "../../services/restaurantImages";

interface MenuForm {
  q: string;
  vegType: "" | Dish["veg_type"];
  jainFriendly: boolean;
  minPrice: string;
  maxPrice: string;
  category: string;
}

const initialForm: MenuForm = {
  q: "",
  vegType: "",
  jainFriendly: false,
  minPrice: "",
  maxPrice: "",
  category: "",
};

function getVegType(value: string): MenuForm["vegType"] {
  if (value === "veg" || value === "egg" || value === "nonveg") return value;
  return "";
}

function toMenuFilters(form: MenuForm): MenuSearchFilters {
  return {
    ...(form.q.trim() ? { q: form.q.trim() } : {}),
    ...(form.vegType ? { veg_type: form.vegType } : {}),
    ...(form.jainFriendly ? { jain_friendly: true } : {}),
    ...(form.minPrice ? { min_price: Number(form.minPrice) } : {}),
    ...(form.maxPrice ? { max_price: Number(form.maxPrice) } : {}),
    ...(form.category ? { category: form.category } : {}),
  };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The menu request failed unexpectedly.";
}

function MenuSkeleton() {
  return (
    <article aria-hidden="true" className="dish-card dish-skeleton">
      <div className="skeleton-block skeleton-dish-image" />
      <div className="dish-card-content">
        <div className="skeleton-block skeleton-dish-title" />
        <div className="skeleton-block skeleton-dish-description" />
        <div className="skeleton-block skeleton-dish-action" />
      </div>
    </article>
  );
}

export function RestaurantMenuPage({ restaurantId }: { restaurantId: string }) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [form, setForm] = useState<MenuForm>(initialForm);
  const [isLoadingRestaurant, setIsLoadingRestaurant] = useState(true);
  const [isLoadingMenu, setIsLoadingMenu] = useState(true);
  const [restaurantError, setRestaurantError] = useState("");
  const [menuError, setMenuError] = useState("");
  const [filterError, setFilterError] = useState("");
  const [hasLoadedMenu, setHasLoadedMenu] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoadingRestaurant(true);
    setIsLoadingMenu(true);

    Promise.resolve(getLocalRestaurant(restaurantId))
      .then((response) => {
        if (!response) throw new Error("Restaurant was not found in the supplied dataset.");
        if (!active) return;
        setRestaurant(response);
        setRestaurantError("");
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setRestaurant(null);
        setRestaurantError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setIsLoadingRestaurant(false);
      });

    Promise.resolve(getLocalMenu(restaurantId))
      .then((response) => {
        if (!active) return;
        setDishes(response);
        setCategories([
          ...new Set(response.map((dish) => dish.category).filter((x): x is string => Boolean(x))),
        ]);
        setMenuError("");
        setHasLoadedMenu(true);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setDishes([]);
        setCategories([]);
        setMenuError(getErrorMessage(requestError));
        setHasLoadedMenu(false);
      })
      .finally(() => {
        if (active) setIsLoadingMenu(false);
      });

    return () => {
      active = false;
    };
  }, [restaurantId]);

  const requestMenu = async (filters: MenuForm) => {
    setIsLoadingMenu(true);
    setMenuError("");
    setFilterError("");
    try {
      const localFilters = toMenuFilters(filters);
      const response = getLocalMenu(restaurantId).filter(
        (dish) =>
          (!localFilters.q || dish.name.toLowerCase().includes(localFilters.q.toLowerCase())) &&
          (!localFilters.veg_type || dish.veg_type === localFilters.veg_type) &&
          (!localFilters.jain_friendly || dish.jain_friendly) &&
          (localFilters.min_price === undefined || dish.price >= localFilters.min_price) &&
          (localFilters.max_price === undefined || dish.price <= localFilters.max_price) &&
          (!localFilters.category || dish.category === localFilters.category),
      );
      setDishes(response);
      setCategories([
        ...new Set(
          getLocalMenu(restaurantId)
            .map((dish) => dish.category)
            .filter((x): x is string => Boolean(x)),
        ),
      ]);
      setHasLoadedMenu(true);
    } catch (requestError) {
      setDishes([]);
      setMenuError(getErrorMessage(requestError));
      setHasLoadedMenu(false);
    } finally {
      setIsLoadingMenu(false);
    }
  };

  const submitMenuSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minPrice = form.minPrice ? Number(form.minPrice) : undefined;
    const maxPrice = form.maxPrice ? Number(form.maxPrice) : undefined;
    if (
      (minPrice !== undefined && (!Number.isFinite(minPrice) || minPrice < 0)) ||
      (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice < 0))
    ) {
      setFilterError("Enter a valid non-negative price.");
      return;
    }
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      setFilterError("Minimum price cannot be greater than maximum price.");
      return;
    }
    void requestMenu(form);
  };

  const clearMenuFilters = () => {
    setForm(initialForm);
    void requestMenu(initialForm);
  };

  return (
    <div className="restaurant-page menu-page">
      <RestaurantHeader activePage="restaurants" />
      <main>
        <section aria-label="Restaurant information" className="restaurant-cover-section">
          {isLoadingRestaurant ? (
            <div aria-label="Loading restaurant details" className="restaurant-cover-skeleton">
              <div className="skeleton-block skeleton-cover-title" />
              <div className="skeleton-block skeleton-cover-meta" />
            </div>
          ) : restaurant ? (
            <div className="restaurant-cover">
              <RestaurantImage
                alt={`Cover photo of ${restaurant.name}`}
                className="restaurant-cover-image"
                imageUrl={getRestaurantImage(restaurant.id, restaurant.image_url)}
              />
              <div className="restaurant-cover-shade" />
              <div className="restaurant-page-container restaurant-cover-content">
                <a className="restaurant-back-link" href="/restaurants">
                  ← All restaurants
                </a>
                <span className={`restaurant-open-badge${restaurant.is_open ? "" : " closed"}`}>
                  <i /> {restaurant.is_open ? "Open now" : "Closed now"}
                </span>
                <h1>{restaurant.name}</h1>
                <p>
                  {restaurant.cuisine} <span>·</span> {restaurant.city}
                </p>
                <div className="restaurant-cover-meta">
                  <span>
                    <b>★</b> {restaurant.rating.toFixed(1)} rating
                  </span>
                  <span>
                    <ChatIcon name="clock" />{" "}
                    {restaurant.delivery_eta_minutes == null
                      ? "ETA unavailable"
                      : `${restaurant.delivery_eta_minutes} min delivery`}
                  </span>
                  <span>{restaurant.open_hours}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="restaurant-page-container restaurant-detail-error" role="alert">
              <span className="restaurant-state-icon">
                <ChatIcon name="restaurant" />
              </span>
              <div>
                <strong>Restaurant details are unavailable.</strong>
                <p>{restaurantError || "The restaurant was not returned by the Commerce API."}</p>
                <button
                  className="button button-outline"
                  onClick={() => window.location.reload()}
                  type="button"
                >
                  Try again
                </button>
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="menu-title" className="restaurant-menu-section">
          <div className="restaurant-page-container">
            <div className="restaurant-menu-heading">
              <div>
                <div className="restaurant-page-eyebrow">
                  <span /> FROM THE MENU
                </div>
                <h2 id="menu-title">
                  {restaurant ? `Menu at ${restaurant.name}` : "Explore the menu"}
                </h2>
                <p>Dietary and allergen details are shown only when supplied by the menu data.</p>
              </div>
              {restaurant && (
                <div className="menu-open-summary">
                  <span className={`menu-open-indicator${restaurant.is_open ? " is-open" : ""}`} />
                  {restaurant.is_open ? "Accepting orders" : "Not accepting orders"}
                </div>
              )}
            </div>

            <form className="menu-filter-card" onSubmit={submitMenuSearch}>
              <label className="menu-search-input">
                <ChatIcon name="restaurant" />
                <span className="visually-hidden">Search menu dishes</span>
                <input
                  onChange={(event) =>
                    setForm((current) => ({ ...current, q: event.target.value }))
                  }
                  placeholder="Search dishes..."
                  type="search"
                  value={form.q}
                />
              </label>
              <label className="menu-filter-select">
                <span>Diet</span>
                <select
                  onChange={(event) =>
                    setForm((current) => ({ ...current, vegType: getVegType(event.target.value) }))
                  }
                  value={form.vegType}
                >
                  <option value="">All dishes</option>
                  <option value="veg">Vegetarian</option>
                  <option value="nonveg">Non-vegetarian</option>
                  <option value="egg">Contains egg</option>
                </select>
              </label>
              <label className="menu-filter-select">
                <span>Category</span>
                <select
                  disabled={categories.length === 0}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, category: event.target.value }))
                  }
                  value={form.category}
                >
                  <option value="">
                    {categories.length > 0 ? "All categories" : "Not provided by data"}
                  </option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
              <label className="menu-price-input">
                <span>Min ₹</span>
                <input
                  min="0"
                  onChange={(event) =>
                    setForm((current) => ({ ...current, minPrice: event.target.value }))
                  }
                  placeholder="Any"
                  type="number"
                  value={form.minPrice}
                />
              </label>
              <label className="menu-price-input">
                <span>Max ₹</span>
                <input
                  min="0"
                  onChange={(event) =>
                    setForm((current) => ({ ...current, maxPrice: event.target.value }))
                  }
                  placeholder="Any"
                  type="number"
                  value={form.maxPrice}
                />
              </label>
              <label className="menu-jain-filter">
                <input
                  checked={form.jainFriendly}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, jainFriendly: event.target.checked }))
                  }
                  type="checkbox"
                />
                <span className="filter-checkbox" />
                Jain-friendly
              </label>
              <button
                className="button button-primary menu-apply-button"
                disabled={isLoadingMenu}
                type="submit"
              >
                {isLoadingMenu ? "Loading…" : "Apply filters"}
              </button>
            </form>

            {categories.length === 0 && !isLoadingMenu && (
              <p className="menu-category-note" role="status">
                The supplied dataset has no dish category field. Category filtering needs verified
                categories from the API.
              </p>
            )}
            {filterError && (
              <p className="menu-filter-error" role="alert">
                {filterError}
              </p>
            )}

            <div className="menu-results-heading">
              <h3>
                {isLoadingMenu
                  ? "Loading dishes…"
                  : menuError
                    ? "Menu unavailable"
                    : hasLoadedMenu
                      ? `${dishes.length} ${dishes.length === 1 ? "dish" : "dishes"}`
                      : "Menu data unavailable"}
              </h3>
              {hasLoadedMenu && dishes.length > 0 && <span>Menu items from the local dataset</span>}
            </div>

            {menuError && (
              <div className="restaurant-error-state menu-error-state" role="alert">
                <span className="restaurant-state-icon">
                  <ChatIcon name="restaurant" />
                </span>
                <div>
                  <strong>We couldn’t load this menu.</strong>
                  <p>{menuError}</p>
                </div>
                <button
                  className="button button-outline"
                  disabled={isLoadingMenu}
                  onClick={() => void requestMenu(form)}
                  type="button"
                >
                  Try again
                </button>
              </div>
            )}

            {isLoadingMenu ? (
              <div aria-label="Loading menu" className="dish-grid">
                {Array.from({ length: 6 }, (_, index) => (
                  <MenuSkeleton key={index} />
                ))}
              </div>
            ) : dishes.length > 0 ? (
              <div className="dish-grid">
                {dishes.map((dish) => (
                  <DishCard
                    dish={dish}
                    key={dish.id}
                    restaurantOpen={restaurant?.is_open ?? false}
                  />
                ))}
              </div>
            ) : hasLoadedMenu ? (
              <div className="restaurant-empty-state menu-empty-state">
                <span className="restaurant-state-icon">
                  <ChatIcon name="restaurant" />
                </span>
                <h3>No menu items match those filters.</h3>
                <p>Try a different search, dietary preference, or price range.</p>
                <button className="button button-outline" onClick={clearMenuFilters} type="button">
                  Clear filters
                </button>
              </div>
            ) : !menuError ? (
              <div className="restaurant-empty-state menu-empty-state">
                <span className="restaurant-state-icon">
                  <ChatIcon name="restaurant" />
                </span>
                <h3>Menu data is not available yet.</h3>
                <p>Connect the Commerce API to browse verified dishes and dietary information.</p>
              </div>
            ) : null}
          </div>
        </section>
      </main>
      <footer className="restaurant-page-footer">
        <div className="restaurant-page-container">
          <span>© {new Date().getFullYear()} Twiggy Genie</span>
          <span>
            Good food starts with a good choice. <b>✿</b>
          </span>
        </div>
      </footer>
    </div>
  );
}
