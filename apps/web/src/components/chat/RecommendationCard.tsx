import { useState } from "react";
import type { FoodRecommendation } from "../../types/chat";
import { ChatIcon } from "./ChatIcon";
import { NutritionInformation } from "../restaurants/NutritionInformation";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function RecommendationCard({
  recommendation,
  onAddToCart,
}: {
  recommendation: FoodRecommendation;
  onAddToCart: (recommendation: FoodRecommendation) => Promise<void>;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState("");

  const addToCart = async () => {
    setIsAdding(true);
    setError("");
    try {
      await onAddToCart(recommendation);
      setAdded(true);
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not add this item to your cart.",
      );
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <article className="recommendation-card">
      {recommendation.imageUrl && !imageFailed ? (
        <img
          alt=""
          className="recommendation-image"
          loading="lazy"
          onError={() => setImageFailed(true)}
          src={recommendation.imageUrl}
        />
      ) : (
        <div aria-hidden="true" className="recommendation-image recommendation-image-placeholder">
          <span>✿</span>
        </div>
      )}
      <div className="recommendation-details">
        <div className="recommendation-restaurant">{recommendation.restaurantName}</div>
        <h3>{recommendation.dishName}</h3>
        <div className="recommendation-meta">
          <strong>{rupees.format(recommendation.price)}</strong>
          {typeof recommendation.dishRating === "number" && (
            <span aria-label={`Dish rating ${recommendation.dishRating.toFixed(1)} out of 5`}>
              â˜… {recommendation.dishRating.toFixed(1)}
            </span>
          )}
          {typeof recommendation.restaurantRating === "number" && (
            <span
              aria-label={`Restaurant rating ${recommendation.restaurantRating.toFixed(1)} out of 5`}
            >
              ★ {recommendation.restaurantRating.toFixed(1)}
            </span>
          )}
          {typeof recommendation.estimatedDeliveryMinutes === "number" && (
            <span>
              <ChatIcon name="clock" /> {recommendation.estimatedDeliveryMinutes} min
            </span>
          )}
        </div>
        <p className="text-xs font-medium text-emerald-700">
          {recommendation.isRestaurantOpen ? "Open for orders" : "Currently closed"}
        </p>
        {recommendation.reasons?.length ? (
          <p className="recommendation-reasons">{recommendation.reasons.join(" ")}</p>
        ) : null}
        <NutritionInformation nutrition={recommendation.nutrition} />
        <button
          className="button button-primary recommendation-add"
          disabled={
            !recommendation.isRestaurantOpen ||
            isAdding ||
            added
          }
          onClick={addToCart}
          type="button"
        >
          {!recommendation.isRestaurantOpen
            ? "Closed to orders"
            : isAdding
              ? "Adding..."
              : added
                ? "Added to Cart"
                : "Add to Cart"}
        </button>
        {error && (
          <p className="recommendation-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}
