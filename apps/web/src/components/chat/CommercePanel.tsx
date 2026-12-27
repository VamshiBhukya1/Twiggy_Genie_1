import { useEffect, useState } from "react";
import {
  cancelOrder,
  getCart,
  getOrders,
  placeOrder,
  previewOrder,
  removeCartItem,
  trackOrder,
  updateCartQuantity,
} from "../../services/commerceApi";
import type { CartSnapshot, CustomerOrder, OrderPreview } from "../../services/commerceApi";
import { getFoodImage, getFoodImageFallback } from "../../services/foodImages";
import { RestaurantImage } from "../restaurants/RestaurantImage";
import { calculateCartNutrition } from "@twiggy/shared";
import { NutritionInformation } from "../restaurants/NutritionInformation";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function CommercePanel({
  mode,
  isCustomer,
  onClose,
  onCartCountChange,
  onRequireAccount,
}: {
  mode: "cart" | "orders";
  isCustomer: boolean;
  onClose: () => void;
  onCartCountChange: (count: number) => void;
  onRequireAccount: () => void;
}) {
  const [cart, setCart] = useState<CartSnapshot | null>(null);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [orderComplete, setOrderComplete] = useState<CustomerOrder | null>(null);
  const [reconfirmed, setReconfirmed] = useState(false);
  const [awaitingReconfirmation, setAwaitingReconfirmation] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refreshCart = async () => {
    const next = await getCart();
    setCart(next);
    onCartCountChange(next.items.reduce((sum, item) => sum + item.quantity, 0));
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const load = mode === "cart" ? getCart() : getOrders();
    void load
      .then((result) => {
        if (!active) return;
        if (mode === "cart") {
          const next = result as CartSnapshot;
          setCart(next);
          onCartCountChange(next.items.reduce((sum, item) => sum + item.quantity, 0));
        } else {
          setOrders(result as CustomerOrder[]);
        }
      })
      .catch((cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : "Could not load commerce data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, onCartCountChange]);

  const changeQuantity = async (itemId: string, quantity: number) => {
    setBusy(true);
    setError("");
    try {
      await updateCartQuantity(itemId, quantity);
      await refreshCart();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the cart.");
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async (itemId: string) => {
    setBusy(true);
    setError("");
    try {
      await removeCartItem(itemId);
      await refreshCart();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove the cart item.");
    } finally {
      setBusy(false);
    }
  };

  const createPreview = async () => {
    if (!isCustomer) {
      onRequireAccount();
      return;
    }
    setBusy(true);
    setError("");
    try {
      setPreview(await previewOrder());
      setReconfirmed(false);
      setAwaitingReconfirmation(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not preview the order.");
    } finally {
      setBusy(false);
    }
  };

  const confirmOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      const { order } = await placeOrder(
        preview.confirmationId,
        preview.requires_reconfirmation && awaitingReconfirmation && reconfirmed,
      );
      setOrderComplete(order);
      setPreview(null);
      await refreshCart();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not place the order.";
      if (preview.requires_reconfirmation && !awaitingReconfirmation && message.includes("(428")) {
        setAwaitingReconfirmation(true);
        setError("");
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const refreshOrder = async (orderId: string) => {
    setBusy(true);
    setError("");
    try {
      const order = await trackOrder(orderId);
      setOrders((current) => current.map((item) => (item.id === order.id ? order : item)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not track the order.");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (orderId: string) => {
    setBusy(true);
    setError("");
    try {
      const order = await cancelOrder(orderId);
      setOrders((current) => current.map((item) => (item.id === order.id ? order : item)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel the order.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <section
        aria-labelledby="commerce-panel-title"
        aria-modal="true"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
        role="dialog"
      >
        <div className="mb-6 flex items-start justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              Twiggy Genie
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900" id="commerce-panel-title">
              {mode === "cart" ? "Your cart" : "Your orders"}
            </h2>
          </div>
          <button aria-label="Close" className="px-3 py-1 text-xl" onClick={onClose} type="button">
            ×
          </button>
        </div>

        {loading && <p role="status">Loading your {mode}…</p>}
        {error && (
          <p className="mb-4 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}

        {mode === "cart" && cart && (
          <div className="space-y-4">
            {cart.items.length > 0 && (() => {
              const cartNutrition = calculateCartNutrition(
                cart.items.map((item) => ({
                  dishName: item.dish.name,
                  quantity: item.quantity,
                  nutrition: item.dish.nutrition,
                })),
              );
              return (
                <section aria-label="Cart nutrition totals" className="cart-nutrition-total">
                  <h3>Cart nutrition totals</h3>
                  {cartNutrition.totals ? (
                    <p>
                      {Math.round(cartNutrition.totals.caloriesKcal)} kcal ·{" "}
                      {cartNutrition.totals.proteinG.toFixed(1)} g protein ·{" "}
                      {cartNutrition.totals.carbohydratesG.toFixed(1)} g carbs ·{" "}
                      {cartNutrition.totals.totalFatG.toFixed(1)} g fat ·{" "}
                      {cartNutrition.totals.fiberG.toFixed(1)} g fiber ·{" "}
                      {cartNutrition.totals.sugarG.toFixed(1)} g sugar ·{" "}
                      {Math.round(cartNutrition.totals.sodiumMg)} mg sodium
                    </p>
                  ) : (
                    <p>
                      Total unavailable because nutrition information is missing for{" "}
                      {cartNutrition.missingDishNames.join(", ")}.
                    </p>
                  )}
                </section>
              );
            })()}
            {cart.restaurant && <p className="font-semibold">{cart.restaurant.name}</p>}
            {cart.items.length === 0 ? (
              <p>Your cart is empty.</p>
            ) : (
              cart.items.map((item) => (
                <article
                  className="flex items-center justify-between gap-4 border-b border-slate-100 py-3"
                  key={item.id}
                >
                  <RestaurantImage
                    alt={item.dish.name}
                    className="cart-dish-image"
                    fallbackUrl={getFoodImageFallback(item.dish.name)}
                    imageUrl={getFoodImage(item.dish.name, item.dish.image_url)}
                  />
                  <div>
                    <strong>{item.dish.name}</strong>
                    <p className="text-sm text-slate-600">
                      {rupees.format(item.dish.price)} each · {rupees.format(item.lineTotal)}
                    </p>
                    <NutritionInformation nutrition={item.dish.nutrition} />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      aria-label={`Decrease ${item.dish.name}`}
                      className="rounded border px-3 py-1"
                      disabled={busy || item.quantity <= 1}
                      onClick={() => void changeQuantity(item.id, item.quantity - 1)}
                      type="button"
                    >
                      −
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      aria-label={`Increase ${item.dish.name}`}
                      className="rounded border px-3 py-1"
                      disabled={busy}
                      onClick={() => void changeQuantity(item.id, item.quantity + 1)}
                      type="button"
                    >
                      +
                    </button>
                    <button
                      className="ml-2 text-sm text-red-700 underline"
                      disabled={busy}
                      onClick={() => void removeItem(item.id)}
                      type="button"
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))
            )}
            {cart.items.length > 0 && (
              <div className="space-y-1 border-t border-slate-200 pt-4 text-right">
                <p>Subtotal: {rupees.format(cart.subtotal)}</p>
                <p>Delivery: {rupees.format(cart.deliveryFee)}</p>
                <p>Taxes: {rupees.format(cart.taxes)}</p>
                <p className="text-lg font-bold">Total: {rupees.format(cart.total)}</p>
                {!preview && !orderComplete && (
                  <button
                    className="mt-3 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void createPreview()}
                    type="button"
                  >
                    Review order
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {preview && (
          <section
            className="mt-5 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4"
            aria-label="Order preview"
          >
            <h3 className="font-semibold">Review before ordering · {preview.restaurant.name}</h3>
            {preview.items.map((item) => (
              <div className="flex items-center gap-3" key={item.dishId}>
                <RestaurantImage
                  alt={item.name}
                  className="cart-dish-image"
                  fallbackUrl={getFoodImageFallback(item.name)}
                  imageUrl={getFoodImage(item.name)}
                />
                <p>
                  {item.quantity} × {item.name} — {rupees.format(item.unitPrice * item.quantity)}
                </p>
              </div>
            ))}
            <p>
              Delivery to: {preview.deliveryAddress.street}, {preview.deliveryAddress.city}
            </p>
            <p>
              Estimated delivery:{" "}
              {preview.estimatedDeliveryMinutes === null
                ? "Unavailable without a location pin."
                : `${preview.estimatedDeliveryMinutes} min`}
            </p>
            <p className="text-lg font-bold">Total: {rupees.format(preview.total)}</p>
            <p className="break-all text-xs text-slate-600">
              Confirmation ID: {preview.confirmationId}
            </p>
            {preview.requires_reconfirmation &&
              (awaitingReconfirmation ? (
                <label className="flex gap-2 text-sm">
                  <input
                    checked={reconfirmed}
                    onChange={(event) => setReconfirmed(event.target.checked)}
                    type="checkbox"
                  />{" "}
                  I confirm this high-value order a second time.
                </label>
              ) : (
                <p className="text-sm text-amber-800">
                  Orders above ₹2,000 require a second confirmation after this review.
                </p>
              ))}
            <div className="flex gap-3">
              <button
                className="rounded-xl border px-4 py-2"
                disabled={busy}
                onClick={() => setPreview(null)}
                type="button"
              >
                Back to cart
              </button>
              <button
                className="rounded-xl bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
                disabled={busy || (awaitingReconfirmation && !reconfirmed)}
                onClick={() => void confirmOrder()}
                type="button"
              >
                {awaitingReconfirmation
                  ? "Confirm again and place order"
                  : preview.requires_reconfirmation
                    ? "Confirm order to continue"
                    : "Confirm and place order"}
              </button>
            </div>
          </section>
        )}

        {orderComplete && (
          <section className="mt-5 rounded-2xl bg-emerald-50 p-4" role="status">
            <h3 className="font-semibold">Order placed</h3>
            <p>Order ID: {orderComplete.id}</p>
            <p>Status: {orderComplete.status}</p>
          </section>
        )}

        {mode === "orders" && !loading && orders.length === 0 && <p>You have no orders yet.</p>}
        {mode === "orders" &&
          orders.map((order) => (
            <article className="mb-4 rounded-2xl border border-slate-200 p-4" key={order.id}>
              <div className="flex flex-wrap justify-between gap-2">
                <strong>Order {order.id}</strong>
                <span>{order.status}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {order.items.map((item) => (
                  <RestaurantImage
                    alt={item.name}
                    className="cart-dish-image"
                    fallbackUrl={getFoodImageFallback(item.name)}
                    imageUrl={getFoodImage(item.name)}
                    key={item.dishId}
                  />
                ))}
              </div>
              <p className="font-semibold">{rupees.format(order.total)}</p>
              <div className="mt-3 flex gap-3">
                <button
                  className="text-sm text-emerald-800 underline"
                  disabled={busy}
                  onClick={() => void refreshOrder(order.id)}
                  type="button"
                >
                  Track order
                </button>
                {["PLACED", "ACCEPTED"].includes(order.status) && (
                  <button
                    className="text-sm text-red-700 underline"
                    disabled={busy}
                    onClick={() => void cancel(order.id)}
                    type="button"
                  >
                    Cancel order
                  </button>
                )}
              </div>
            </article>
          ))}
      </section>
    </div>
  );
}
