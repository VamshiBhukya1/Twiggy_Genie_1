import type { Restaurant } from "@twiggy/shared";
import { ChatIcon } from "../chat/ChatIcon";
import { RestaurantImage } from "./RestaurantImage";
import { getRestaurantImage } from "../../services/restaurantImages";

function priceBandLabel(priceBand: number): string {
  return "₹".repeat(priceBand);
}

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  return (
    <article className="restaurant-card">
      <div className="restaurant-card-image-wrap">
        <RestaurantImage
          alt={`Photo of ${restaurant.name}`}
          className="restaurant-card-image"
          imageUrl={getRestaurantImage(restaurant.id, restaurant.image_url)}
          fallbackLabel={restaurant.cuisine}
        />
        <span className={`restaurant-open-badge${restaurant.is_open ? "" : " closed"}`}>
          <i /> {restaurant.is_open ? "Open now" : "Closed now"}
        </span>
      </div>
      <div className="restaurant-card-body">
        <div className="restaurant-card-title-row">
          <div>
            <h2>{restaurant.name}</h2>
            <p>{restaurant.cuisine}</p>
          </div>
          <span
            aria-label={`${restaurant.rating.toFixed(1)} out of 5 rating`}
            className="restaurant-rating"
          >
            <span aria-hidden="true">★</span> {restaurant.rating.toFixed(1)}
          </span>
        </div>
        <div className="restaurant-card-meta">
          <span className="restaurant-city">
            <ChatIcon name="restaurant" /> {restaurant.city}
          </span>
          <span
            aria-label={`Price band ${restaurant.price_band}`}
            className="restaurant-price-band"
          >
            {priceBandLabel(restaurant.price_band)}
          </span>
        </div>
        <a
          className="button button-outline restaurant-view-menu"
          href={`/restaurants/${encodeURIComponent(restaurant.id)}`}
        >
          View Menu <span aria-hidden="true">→</span>
        </a>
      </div>
    </article>
  );
}
