import { useState } from "react";
import type { Dish } from "@twiggy/shared";
import { addDishToCart } from "../../services/restaurantApi";
import { ChatIcon } from "../chat/ChatIcon";
import { RestaurantImage } from "./RestaurantImage";
import { getFoodImage, getFoodImageFallback } from "../../services/foodImages";
import { NutritionInformation } from "./NutritionInformation";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function dietaryLabel(vegType: Dish["veg_type"]): string {
  if (vegType === "veg") return "Vegetarian";
  if (vegType === "egg") return "Contains egg";
  return "Non-vegetarian";
}

export function DishCard({ dish, restaurantOpen }: { dish: Dish; restaurantOpen: boolean }) {
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState("");

  const handleAdd = async () => {
    setIsAdding(true);
    setError("");
    try {
      await addDishToCart(dish, quantity);
      setAdded(true);
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not add this dish to your cart.",
      );
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <article className="dish-card">
      <RestaurantImage
        alt={`Photo of ${dish.name}`}
        className="dish-card-image"
        imageUrl={getFoodImage(dish.name, dish.image_url, dish.veg_type)}
        fallbackUrl={getFoodImageFallback(dish.name, dish.veg_type)}
      />
      <div className="dish-card-content">
        <div className="dish-badges">
          <span className={`diet-badge diet-${dish.veg_type}`}>{dietaryLabel(dish.veg_type)}</span>
          {dish.jain_friendly && <span className="jain-badge">Jain-friendly</span>}
          {dish.category && <span className="category-badge">{dish.category}</span>}
        </div>
        <div className="dish-title-row">
          <div>
            <h2>{dish.name}</h2>
            <p>{dish.description || "No description provided with this menu item."}</p>
          </div>
          <strong className="dish-price">{rupees.format(dish.price)}</strong>
        </div>
        <div className="dish-information">
          {dish.allergens === null ? (
            <span>
              <b>Allergens:</b> Information unavailable
            </span>
          ) : dish.allergens.length > 0 ? (
            <span>
              <b>Allergens:</b> {dish.allergens.join(", ")}
            </span>
          ) : (
            <span>
              <b>Allergens:</b> None listed
            </span>
          )}
          <span>
            <b>Jain:</b> {dish.jain_friendly ? "Marked friendly" : "Not marked friendly"}
          </span>
        </div>
        <NutritionInformation nutrition={dish.nutrition} />
        <div className="dish-card-actions">
          <div aria-label={`Quantity ${quantity}`} className="quantity-control">
            <button
              aria-label={`Decrease ${dish.name} quantity`}
              disabled={quantity <= 1 || isAdding}
              onClick={() => setQuantity((current) => Math.max(1, current - 1))}
              type="button"
            >
              −
            </button>
            <span>{quantity}</span>
            <button
              aria-label={`Increase ${dish.name} quantity`}
              disabled={isAdding}
              onClick={() => setQuantity((current) => current + 1)}
              type="button"
            >
              +
            </button>
          </div>
          <button
            className="button button-primary dish-add-button"
            disabled={!restaurantOpen || isAdding || added}
            onClick={handleAdd}
            type="button"
          >
            {!restaurantOpen
              ? "Closed to orders"
              : isAdding
                ? "Adding…"
                : added
                  ? "Added"
                  : "Add to Cart"}
            {restaurantOpen && !added && !isAdding && <ChatIcon name="cart" />}
          </button>
        </div>
        {error && (
          <p className="dish-action-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}
