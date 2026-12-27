import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  cancelOrder,
  getCart,
  getOrders,
  placeOrder,
  previewOrder,
  removeCartItem,
  trackOrder,
  updateCartQuantity,
} from "../services/commerceApi";
import {
  hasCustomerSession,
  getCustomerUser,
  loginCustomer,
  logoutCustomer,
  refreshCustomerSession,
  registerCustomer,
  updateCustomerProfile,
} from "../services/apiClient";
import type {
  CustomerAddress,
  CustomerProfileInput,
  CustomerUser,
  GeocodedLocation,
} from "../services/apiClient";
import type { CartSnapshot, CustomerOrder, OrderPreview } from "../services/commerceApi";
import { RestaurantHeader } from "./restaurants/RestaurantHeader";
import { RestaurantImage } from "./restaurants/RestaurantImage";
import { getRestaurant } from "../services/restaurantApi";
import { getFoodImage, getFoodImageFallback } from "../services/foodImages";
import { getRestaurantImage } from "../services/restaurantImages";

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="restaurant-page">
      <RestaurantHeader activePage="restaurants" />
      <main className="restaurant-page-container" style={{ paddingTop: 36, paddingBottom: 64 }}>
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}
function Failure({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="commerce-error" role="alert">
      <p>{message}</p>
      {retry && (
        <button className="commerce-button commerce-button-secondary" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
const statusLabels: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
const lifecycle = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
function statusLabel(status: string) {
  return statusLabels[status] ?? status.replace(/_/g, " ");
}
function canCancel(status: string) {
  return ["PLACED", "ACCEPTED"].includes(status);
}
function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : dateTime.format(date);
}
function OrderStatus({ status }: { status: string }) {
  return (
    <span className={`order-status order-status-${status.toLowerCase()}`}>
      <span aria-hidden="true" />
      {statusLabel(status)}
    </span>
  );
}

export function CartPage() {
  const loadVersion = useRef(0);
  const [cart, setCart] = useState<CartSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [notice, setNotice] = useState("");
  const [awaitingReconfirmation, setAwaitingReconfirmation] = useState(false);
  const [locationEditorOpen, setLocationEditorOpen] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [selectedLocation, setSelectedLocation] = useState<GeocodedLocation | null>(null);
  const [street, setStreet] = useState("");
  const [addressCity, setAddressCity] = useState("");
  const [addressState, setAddressState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [locationSectionVisible, setLocationSectionVisible] = useState(false);
  const customerAddress =
    getCustomerUser()?.addresses.find((entry) => entry.label?.toLowerCase() === "default") ??
    getCustomerUser()?.addresses[0];
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setError("");
    if (!hasCustomerSession()) {
      setCart(null);
      setError("Sign in to view your cart.");
      return;
    }
    try {
      const next = await getCart();
      if (version === loadVersion.current) setCart(next);
    } catch (e) {
      if (version === loadVersion.current)
        setError(e instanceof Error ? e.message : "Could not load cart.");
    }
  }, []);
  useEffect(() => {
    void load();
    return () => {
      loadVersion.current += 1;
    };
  }, [load]);
  const mutate = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      setPreview(null);
      setAwaitingReconfirmation(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cart update failed.");
    } finally {
      setBusy(false);
    }
  };
  const openLocationEditor = () => {
    setError("");
    const address =
      getCustomerUser()?.addresses.find((entry) => entry.label?.toLowerCase() === "default") ??
      getCustomerUser()?.addresses[0];
    setStreet(address?.street ?? "");
    setAddressCity(address?.city ?? getCustomerUser()?.preferences.city ?? "");
    setAddressState(address?.state ?? "");
    setPostalCode(address?.postalCode ?? "");
    setSelectedLocation(
      address?.lat !== undefined && address.lng !== undefined
        ? {
            formattedAddress: [address.street, address.city, address.state, address.postalCode]
              .filter(Boolean)
              .join(", "),
            lat: address.lat,
            lng: address.lng,
          }
        : null,
    );
    setLocationError("");
    setLocationEditorOpen(true);
  };
  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationError("This browser can't share its location. Try the address lookup instead.");
      return;
    }
    setLocationBusy(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setSelectedLocation({
          formattedAddress:
            [street.trim(), addressCity.trim()].filter(Boolean).join(", ") ||
            "Current device location",
          lat: coords.latitude,
          lng: coords.longitude,
        });
        setLocationBusy(false);
      },
      (cause) => {
        setLocationError(
          cause.code === cause.PERMISSION_DENIED
            ? "Allow location access in your browser, or try the address lookup."
            : "Couldn't read your current location. Try again or use the address lookup.",
        );
        setLocationBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  };
  const saveLocation = async () => {
    if (!selectedLocation) {
      setLocationError("Select a map location before saving.");
      return;
    }
    const currentUser = await refreshCustomerSession();
    if (!currentUser) {
      setLocationError("Sign in again to save your delivery location.");
      return;
    }
    const address: CustomerAddress = {
      label: "default",
      street: street.trim(),
      city: addressCity.trim(),
      ...(addressState.trim() ? { state: addressState.trim() } : {}),
      ...(postalCode.trim() ? { postalCode: postalCode.trim() } : {}),
      lat: selectedLocation.lat,
      lng: selectedLocation.lng,
    };
    setLocationBusy(true);
    setLocationError("");
    try {
      await updateCustomerProfile({
        name: currentUser.name,
        phone: currentUser.phone,
        preferences: currentUser.preferences,
        addresses: [
          address,
          ...currentUser.addresses.filter((entry) => entry.label?.toLowerCase() !== "default"),
        ],
      });
      setLocationEditorOpen(false);
      setLocationSectionVisible(false);
      setError("");
      setNotice("Delivery location saved. You can now retry checkout.");
    } catch (cause) {
      setLocationError(
        cause instanceof Error ? cause.message : "Could not save the delivery location.",
      );
    } finally {
      setLocationBusy(false);
    }
  };
  return (
    <Page title="Your cart">
      <div className="commerce-page-heading">
        <p>Review your picks, then get something lovely on the way.</p>
      </div>
      {error && <Failure message={error} retry={load} />}
      {error && !hasCustomerSession() && (
        <a className="commerce-button commerce-button-primary" href="/chat?auth=login">
          Sign in to continue
        </a>
      )}
      {notice && (
        <p className="commerce-success" role="status">
          {notice} <a href="/orders">View orders</a>
        </p>
      )}
      {!error && !cart && (
        <div aria-label="Loading cart" className="commerce-skeleton">
          <i />
          <i />
          <i />
        </div>
      )}
      {cart && cart.items.length === 0 && !error && (
        <section className="commerce-empty">
          <span className="commerce-empty-icon" aria-hidden="true">
            ♧
          </span>
          <h2>Your cart is taking a little breather</h2>
          <p>Explore the menu and find something delicious.</p>
          <a className="commerce-button commerce-button-primary" href="/restaurants">
            Continue shopping
          </a>
        </section>
      )}
      {cart?.items.length ? (
        <div className="cart-layout">
          <section className="cart-items-panel">
            <div className="cart-restaurant-heading">
              <RestaurantImage
                alt={cart.restaurant?.name ?? "Restaurant"}
                className="cart-restaurant-image"
                imageUrl={getRestaurantImage(cart.restaurant?.id, cart.restaurant?.image_url)}
              />
              <div>
                <span className="commerce-eyebrow">FROM YOUR KITCHEN</span>
                <h2>{cart.restaurant?.name ?? "Your restaurant"}</h2>
                <p>{cart.restaurant?.cuisine ?? "Made fresh for you"}</p>
              </div>
            </div>
            <div className="cart-lines">
              {cart.items.map((item) => (
                <article className="cart-line" key={item.id}>
                  <RestaurantImage
                    alt={item.dish.name}
                    className="cart-dish-image"
                    imageUrl={getFoodImage(item.dish.name, item.dish.image_url)}
                    fallbackUrl={getFoodImageFallback(item.dish.name)}
                  />
                  <div className="cart-line-details">
                    <h3>{item.dish.name}</h3>
                    <p>{rupees.format(item.dish.price)} each</p>
                    <div aria-label={`Quantity ${item.quantity}`} className="cart-quantity">
                      <button
                        aria-label={`Decrease ${item.dish.name} quantity`}
                        disabled={busy || item.quantity <= 1}
                        onClick={() =>
                          void mutate(() => updateCartQuantity(item.id, item.quantity - 1))
                        }
                      >
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        aria-label={`Increase ${item.dish.name} quantity`}
                        disabled={busy}
                        onClick={() =>
                          void mutate(() => updateCartQuantity(item.id, item.quantity + 1))
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="cart-line-end">
                    <strong>{rupees.format(item.lineTotal)}</strong>
                    <button
                      className="cart-remove"
                      disabled={busy}
                      onClick={() => void mutate(() => removeCartItem(item.id))}
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <a className="commerce-back-link" href="/restaurants">
              ← Continue shopping
            </a>
          </section>
          <aside className="cart-summary">
            <span className="commerce-eyebrow">YOUR ORDER</span>
            <h2>Order summary</h2>
            <div className="summary-row">
              <span>Subtotal</span>
              <span>{rupees.format(cart.subtotal)}</span>
            </div>
            <div className="summary-row">
              <span>Delivery fee</span>
              <span>{rupees.format(cart.deliveryFee)}</span>
            </div>
            {cart.taxes > 0 && (
              <div className="summary-row">
                <span>Taxes</span>
                <span>{rupees.format(cart.taxes)}</span>
              </div>
            )}
            <div className="summary-total">
              <span>Total</span>
              <strong>{rupees.format(cart.total)}</strong>
            </div>
            <button
              className="commerce-button commerce-button-primary commerce-checkout"
              disabled={busy || !cart.items.length}
              onClick={() => {
                setNotice("");
                setError("");
                setAwaitingReconfirmation(false);
                setBusy(true);
                void previewOrder()
                  .then((next) => {
                    setPreview(next);
                    setLocationSectionVisible(false);
                  })
                  .catch((e: unknown) => {
                    setError(e instanceof Error ? e.message : "Could not preview order.");
                    setLocationSectionVisible(true);
                  })
                  .finally(() => setBusy(false));
              }}
            >
              Proceed to checkout
            </button>
            {locationSectionVisible && (
              <section className="checkout-review" aria-label="Delivery location">
                <span className="commerce-eyebrow">DELIVERY LOCATION</span>
                <h3>Choose where to deliver</h3>
                <p>
                  {customerAddress
                    ? `Saved address: ${customerAddress.street}, ${customerAddress.city}${customerAddress.state ? `, ${customerAddress.state}` : ""}${customerAddress.postalCode ? ` ${customerAddress.postalCode}` : ""}`
                    : "No delivery address is saved yet."}
                </p>
                <button
                  className="commerce-button commerce-button-secondary"
                  disabled={locationBusy}
                  onClick={openLocationEditor}
                  type="button"
                >
                  {customerAddress ? "Edit or change address" : "Add delivery address"}
                </button>
              </section>
            )}
            {locationEditorOpen && (
              <section className="checkout-review" aria-label="Edit delivery location">
                <h3>Save your delivery location</h3>
                <input
                  aria-label="Street address"
                  className="account-input"
                  placeholder="Street, building, flat"
                  value={street}
                  onChange={(event) => {
                    setStreet(event.target.value);
                    setSelectedLocation(null);
                  }}
                />
                <input
                  aria-label="Delivery city"
                  className="account-input"
                  placeholder="City"
                  value={addressCity}
                  onChange={(event) => {
                    setAddressCity(event.target.value);
                    setSelectedLocation(null);
                  }}
                />
                <input
                  aria-label="Delivery state"
                  className="account-input"
                  placeholder="State"
                  value={addressState}
                  onChange={(event) => {
                    setAddressState(event.target.value);
                    setSelectedLocation(null);
                  }}
                />
                <input
                  aria-label="Delivery postal code"
                  className="account-input"
                  placeholder="Postal code"
                  value={postalCode}
                  onChange={(event) => {
                    setPostalCode(event.target.value);
                    setSelectedLocation(null);
                  }}
                />
                <button
                  className="commerce-button commerce-button-secondary"
                  disabled={locationBusy}
                  onClick={useCurrentLocation}
                  type="button"
                >
                  {locationBusy ? "Getting location…" : "Use my current location"}
                </button>
                <p>
                  Your browser will ask for location permission. Review the pin in Maps before
                  saving it.
                </p>
                {selectedLocation && (
                  <p role="status">
                    Selected pin: {selectedLocation.formattedAddress} · {selectedLocation.lat},{" "}
                    {selectedLocation.lng}
                  </p>
                )}
                {selectedLocation && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${selectedLocation.lat},${selectedLocation.lng}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Review pin in Google Maps
                  </a>
                )}
                {locationError && (
                  <p className="commerce-error" role="alert">
                    {locationError}
                  </p>
                )}
                <button
                  className="commerce-button commerce-button-primary"
                  disabled={locationBusy || !selectedLocation}
                  onClick={() => void saveLocation()}
                  type="button"
                >
                  Save delivery location
                </button>
              </section>
            )}
            {preview && (
              <section className="checkout-review">
                <span className="commerce-eyebrow">FINAL CHECK</span>
                <h3>Review before placing</h3>
                <p>
                  {preview.restaurant.name} ·{" "}
                  {preview.items.map((x) => `${x.quantity} × ${x.name}`).join(", ")}
                </p>
                <div className="detail-order-items">
                  {preview.items.map((item) => (
                    <RestaurantImage
                      alt={item.name}
                      className="cart-dish-image"
                      fallbackUrl={getFoodImageFallback(item.name)}
                      imageUrl={getFoodImage(item.name)}
                      key={item.dishId}
                    />
                  ))}
                </div>
                <p className="checkout-address">
                  Delivering to {preview.deliveryAddress.street}, {preview.deliveryAddress.city}
                </p>
                <div className="summary-total">
                  <span>Total</span>
                  <strong>{rupees.format(preview.total)}</strong>
                </div>
                {awaitingReconfirmation && (
                  <p className="commerce-error" role="alert">
                    This order exceeds ₹2,000. Review the total and confirm once more.
                  </p>
                )}
                <button
                  className="commerce-button commerce-button-primary commerce-checkout"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    setError("");
                    void placeOrder(preview.confirmationId, awaitingReconfirmation)
                      .then(({ order }) => {
                        setNotice(`Order ${order.id} was placed.`);
                        setPreview(null);
                        setAwaitingReconfirmation(false);
                        load();
                      })
                      .catch((e: unknown) => {
                        const message = e instanceof Error ? e.message : "Could not place order.";
                        if (
                          preview.requires_reconfirmation &&
                          !awaitingReconfirmation &&
                          message.includes("(428")
                        )
                          setAwaitingReconfirmation(true);
                        else setError(message);
                      })
                      .finally(() => setBusy(false));
                  }}
                >
                  {busy
                    ? "Placing order…"
                    : awaitingReconfirmation
                      ? "Confirm this order again"
                      : "Confirm and place order"}
                </button>
              </section>
            )}
          </aside>
        </div>
      ) : null}
    </Page>
  );
}

export function OrdersPage() {
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [restaurants, setRestaurants] = useState<
    Record<string, { id?: string; name: string; image_url?: string | null }>
  >({});
  const load = useCallback(() => {
    setOrders(null);
    setError("");
    if (!hasCustomerSession()) {
      setError("Sign in to view your order history.");
      return;
    }
    void getOrders()
      .then(async (next) => {
        setOrders(next);
        const ids = [...new Set(next.map((order) => order.restaurantId))];
        const metadata = await Promise.all(
          ids.map(async (restaurantId) => {
            try {
              const restaurant = await getRestaurant(restaurantId);
              return [
                restaurantId,
                { id: restaurant.id, name: restaurant.name, image_url: restaurant.image_url },
              ] as const;
            } catch {
              return [restaurantId, null] as const;
            }
          }),
        );
        const restaurantMap: Record<
          string,
          { id?: string; name: string; image_url?: string | null }
        > = {};
        for (const [restaurantId, restaurant] of metadata) {
          if (restaurant) restaurantMap[restaurantId] = restaurant;
        }
        setRestaurants(restaurantMap);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "Could not load orders.");
      });
  }, []);
  useEffect(load, [load]);
  const filteredOrders = useMemo(
    () =>
      (orders ?? []).filter(
        (order) =>
          filter === "ALL" ||
          (filter === "IN_PROGRESS"
            ? !["DELIVERED", "CANCELLED"].includes(order.status)
            : order.status === filter),
      ),
    [filter, orders],
  );
  const inProgressCount = (orders ?? []).filter(
    (order) => !["DELIVERED", "CANCELLED"].includes(order.status),
  ).length;
  const deliveredCount = (orders ?? []).filter((order) => order.status === "DELIVERED").length;
  return (
    <Page title="My Orders">
      <div className="commerce-page-heading">
        <p>Track your orders and revisit your food journey.</p>
      </div>
      {error ? (
        <>
          <Failure message={error} retry={hasCustomerSession() ? load : undefined} />
          {!hasCustomerSession() && <a href="/chat?auth=login">Sign in</a>}
        </>
      ) : orders === null ? (
        <div aria-label="Loading orders" className="orders-skeleton">
          {[1, 2, 3].map((item) => (
            <div className="order-skeleton-card" key={item}>
              <i />
              <span>
                <i />
                <i />
                <i />
              </span>
            </div>
          ))}
        </div>
      ) : orders.length ? (
        <>
          <div className="orders-overview">
            <div>
              <span>ALL ORDERS</span>
              <strong>{orders.length}</strong>
            </div>
            <div>
              <span>IN PROGRESS</span>
              <strong>{inProgressCount}</strong>
            </div>
            <div>
              <span>DELIVERED</span>
              <strong>{deliveredCount}</strong>
            </div>
          </div>
          <div aria-label="Filter orders" className="order-filters">
            {[
              ["ALL", "All"],
              ["IN_PROGRESS", "In Progress"],
              ["DELIVERED", "Delivered"],
              ["CANCELLED", "Cancelled"],
            ].map(([key, label]) => (
              <button
                aria-pressed={filter === key}
                className={filter === key ? "active" : ""}
                key={key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="orders-list">
            {filteredOrders.length ? (
              filteredOrders.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  restaurant={restaurants[order.restaurantId]}
                />
              ))
            ) : (
              <section className="commerce-empty commerce-empty-compact">
                <h2>No {filter === "IN_PROGRESS" ? "in progress" : filter.toLowerCase()} orders</h2>
                <p>Try another filter to see more of your food journey.</p>
              </section>
            )}
          </div>
        </>
      ) : (
        <section className="commerce-empty">
          <span className="commerce-empty-icon" aria-hidden="true">
            ♧
          </span>
          <h2>Your next favorite meal is out there</h2>
          <p>Your order history will show up here after your first order.</p>
          <a className="commerce-button commerce-button-primary" href="/restaurants">
            Explore restaurants
          </a>
        </section>
      )}
    </Page>
  );
}

function OrderCard({
  order,
  restaurant,
}: {
  order: CustomerOrder;
  restaurant?: { id?: string; name: string; image_url?: string | null };
}) {
  const name = restaurant?.name ?? "Restaurant";
  return (
    <article className="order-card">
      <div className="order-card-top">
        <RestaurantImage
          alt={name}
          className="order-restaurant-image"
          imageUrl={getRestaurantImage(restaurant?.id, restaurant?.image_url)}
        />
        <div className="order-card-main">
          <div className="order-title-row">
            <div>
              <h2>{name}</h2>
              <p>
                Order #{order.id.slice(-8).toUpperCase()} · {formatDate(order.placedAt)}
              </p>
            </div>
            <OrderStatus status={order.status} />
          </div>
          <p className="order-items-preview">
            {order.items.map((item) => `${item.quantity} × ${item.name}`).join(" · ")}
          </p>
          <div className="detail-order-items">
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
          <div className="order-card-meta">
            <span>
              {order.items.reduce((sum, item) => sum + item.quantity, 0)}{" "}
              {order.items.reduce((sum, item) => sum + item.quantity, 0) === 1 ? "item" : "items"}
            </span>
            <strong>{rupees.format(order.total)}</strong>
            {order.estimatedDeliveryMinutes != null &&
              !["DELIVERED", "CANCELLED"].includes(order.status) && (
                <span>Est. {order.estimatedDeliveryMinutes} min</span>
              )}
          </div>
        </div>
      </div>
      <div className="order-card-actions">
        <a
          className="commerce-button commerce-button-secondary"
          href={`/orders/${encodeURIComponent(order.id)}`}
        >
          View details
        </a>
        <a
          className="commerce-button commerce-button-primary"
          href={`/orders/${encodeURIComponent(order.id)}`}
        >
          Track order
        </a>
      </div>
    </article>
  );
}

export function OrderDetailPage({ id }: { id: string }) {
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    if (!hasCustomerSession()) {
      setOrder(null);
      setError("Sign in to view order tracking.");
      return;
    }
    void trackOrder(id)
      .then(setOrder)
      .catch((e) => setError(e instanceof Error ? e.message : "Order could not be loaded."));
  }, [id]);
  const [busy, setBusy] = useState(false);
  useEffect(load, [load]);
  return (
    <Page title="Order details">
      <a className="commerce-back-link order-back-link" href="/orders">
        ← Back to orders
      </a>
      {error ? (
        <>
          <Failure message={error} retry={hasCustomerSession() ? load : undefined} />
          {!hasCustomerSession() && <a href="/chat?auth=login">Sign in</a>}
        </>
      ) : !order ? (
        <div aria-label="Loading order details" className="commerce-skeleton">
          <i />
          <i />
          <i />
        </div>
      ) : (
        <OrderDetails
          order={order}
          busy={busy}
          onCancel={async () => {
            setBusy(true);
            setError("");
            try {
              setOrder(await cancelOrder(id));
            } catch (e) {
              setError(e instanceof Error ? e.message : "Cancellation failed.");
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </Page>
  );
}

function OrderDetails({
  order,
  busy,
  onCancel,
}: {
  order: CustomerOrder;
  busy: boolean;
  onCancel: () => void;
}) {
  const [restaurant, setRestaurant] = useState<{
    id?: string;
    name: string;
    cuisine: string;
    image_url?: string | null;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void getRestaurant(order.restaurantId)
      .then((value) => {
        if (active) setRestaurant(value);
      })
      .catch(() => {
        if (active) setRestaurant(null);
      });
    return () => {
      active = false;
    };
  }, [order.restaurantId]);
  const currentIndex = lifecycle.indexOf(order.status);
  const statusTimes = new Map(order.statusHistory.map((entry) => [entry.status, entry.at]));
  return (
    <div className="order-detail-layout">
      <main className="order-detail-main">
        <section className="order-detail-restaurant">
          <RestaurantImage
            alt={restaurant?.name ?? "Restaurant"}
            className="order-detail-image"
            imageUrl={getRestaurantImage(restaurant?.id, restaurant?.image_url)}
          />
          <div>
            <span className="commerce-eyebrow">YOUR ORDER FROM</span>
            <h2>{restaurant?.name ?? "Restaurant"}</h2>
            <p>{restaurant?.cuisine ?? "Order placed"}</p>
          </div>
          <OrderStatus status={order.status} />
        </section>
        <section className="order-detail-section">
          <div className="order-detail-heading">
            <div>
              <span className="commerce-eyebrow">ORDER #{order.id.toUpperCase()}</span>
              <h2>Delivery progress</h2>
            </div>
            <span>{formatDate(order.placedAt)}</span>
          </div>
          {order.status === "CANCELLED" ? (
            <div className="cancelled-notice">
              <OrderStatus status="CANCELLED" />
              <p>This order was cancelled.</p>
            </div>
          ) : (
            <ol className="order-timeline">
              {lifecycle.map((status, index) => {
                const completed = currentIndex >= index;
                const timestamp = statusTimes.get(status);
                return (
                  <li className={completed ? "complete" : ""} key={status}>
                    <span className="timeline-marker">{completed ? "✓" : ""}</span>
                    <div>
                      <strong>{statusLabel(status)}</strong>
                      {timestamp && completed && <time>{formatDate(timestamp)}</time>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <section className="order-detail-section">
          <span className="commerce-eyebrow">DELIVERY ADDRESS</span>
          <p className="delivery-address">
            {order.deliveryAddress.street}
            <br />
            {order.deliveryAddress.city}
          </p>
        </section>
        {canCancel(order.status) && (
          <button
            className="commerce-button commerce-button-danger"
            disabled={busy}
            onClick={onCancel}
          >
            {busy ? "Cancelling…" : "Cancel order"}
          </button>
        )}
      </main>
      <aside className="order-detail-summary">
        <span className="commerce-eyebrow">ORDER SUMMARY</span>
        <h2>Your items</h2>
        <div className="detail-order-items">
          {order.items.map((item) => (
            <div className="detail-order-item" key={item.dishId}>
              <RestaurantImage
                alt={item.name}
                className="cart-dish-image"
                fallbackUrl={getFoodImageFallback(item.name)}
                imageUrl={getFoodImage(item.name)}
              />
              <span>
                <strong>{item.quantity} ×</strong> {item.name}
              </span>
              <span>{rupees.format(item.unitPrice * item.quantity)}</span>
            </div>
          ))}
        </div>
        <div className="summary-row">
          <span>Subtotal</span>
          <span>{rupees.format(order.subtotal)}</span>
        </div>
        <div className="summary-row">
          <span>Delivery fee</span>
          <span>{rupees.format(order.deliveryFee)}</span>
        </div>
        {order.taxes > 0 && (
          <div className="summary-row">
            <span>Taxes</span>
            <span>{rupees.format(order.taxes)}</span>
          </div>
        )}
        <div className="summary-total">
          <span>Total</span>
          <strong>{rupees.format(order.total)}</strong>
        </div>
        {order.estimatedDeliveryMinutes != null &&
          !["DELIVERED", "CANCELLED"].includes(order.status) && (
            <p className="detail-eta">Estimated delivery · {order.estimatedDeliveryMinutes} min</p>
          )}
      </aside>
    </div>
  );
}

const emptyProfile: CustomerProfileInput = {
  name: "",
  preferences: { diet: "veg", allergens: [], city: "Bengaluru", budget: 500 },
  addresses: [],
};
const commonAllergens = [
  "peanuts",
  "tree nuts",
  "dairy",
  "eggs",
  "wheat",
  "soy",
  "sesame",
  "shellfish",
];
export function ProfilePage() {
  const [user, setUser] = useState<CustomerUser | null>(getCustomerUser());
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [form, setForm] = useState<CustomerProfileInput>(() => getCustomerUser() ?? emptyProfile);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(hasCustomerSession());
  const [saved, setSaved] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    void refreshCustomerSession()
      .then((u) => {
        setUser(u);
        if (u) setForm(u);
      })
      .catch((e) => {
        setError(e.message);
        setLoadFailed(true);
      })
      .finally(() => setLoading(false));
  }, []);
  const retryProfileLoad = () => {
    setLoading(true);
    setLoadFailed(false);
    setError("");
    void refreshCustomerSession()
      .then((u) => {
        setUser(u);
        if (u) setForm(u);
      })
      .catch((e) => {
        setError(e.message);
        setLoadFailed(true);
      })
      .finally(() => setLoading(false));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const u =
        mode === "login"
          ? await loginCustomer(email, password)
          : await registerCustomer({ ...form, email, password });
      setUser(u);
      setForm(u);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account request failed.");
    } finally {
      setBusy(false);
    }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || loading) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const updated = await updateCustomerProfile(form);
      setUser(updated);
      setForm(updated);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Profile update failed.");
    } finally {
      setBusy(false);
    }
  };
  const changeForm = (next: CustomerProfileInput) => {
    setForm(next);
    setSaved(false);
  };
  const changeCity = (city: string) => {
    changeForm({
      ...form,
      preferences: { ...form.preferences, city },
      addresses: form.addresses.map((address) => ({ ...address, city })),
    });
  };
  const changeStreet = (street: string) => {
    const [primary, ...otherAddresses] = form.addresses;
    changeForm({
      ...form,
      addresses: [
        {
          ...(primary ?? { label: "default", city: form.preferences.city }),
          street,
          city: form.preferences.city,
        },
        ...otherAddresses,
      ],
    });
  };
  if (loading)
    return (
      <Page title="Account settings">
        <div aria-label="Loading account profile" className="profile-loading">
          <i />
          <i />
          <i />
        </div>
      </Page>
    );
  if (loadFailed)
    return (
      <Page title="Account settings">
        <Failure
          message={error || "Could not load your account details."}
          retry={retryProfileLoad}
        />
      </Page>
    );
  if (!user)
    return (
      <Page title="Account settings">
        <div className="profile-signed-out">
          <span className="commerce-eyebrow">YOUR TWIGGY GENIE ACCOUNT</span>
          <h2>{mode === "signup" ? "Create your account" : "Sign in to your account"}</h2>
          <p>Sign in to view and manage your saved account details.</p>
          <div aria-label="Account access" className="profile-auth-tabs">
            <button
              aria-pressed={mode === "login"}
              className={mode === "login" ? "active" : ""}
              onClick={() => {
                setMode("login");
                setError("");
              }}
              type="button"
            >
              Sign in
            </button>
            <button
              aria-pressed={mode === "signup"}
              className={mode === "signup" ? "active" : ""}
              onClick={() => {
                setMode("signup");
                setError("");
              }}
              type="button"
            >
              Create account
            </button>
          </div>
          <form className="profile-form profile-auth-form" onSubmit={submit}>
            <label className="profile-field">
              <span>Email address</span>
              <input
                autoComplete="email"
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="profile-field">
              <span>Password</span>
              <input
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                minLength={mode === "signup" ? 12 : 1}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {mode === "signup" && (
              <>
                <ProfileFields form={form} setForm={changeForm} />
                <label className="profile-field">
                  <span>Street address</span>
                  <input
                    autoComplete="street-address"
                    required
                    value={form.addresses[0]?.street ?? ""}
                    onChange={(e) => changeStreet(e.target.value)}
                  />
                </label>
              </>
            )}
            {error && <Failure message={error} />}
            <button
              className="commerce-button commerce-button-primary"
              disabled={busy}
              type="submit"
            >
              {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
            </button>
          </form>
        </div>
      </Page>
    );
  return (
    <Page title="Account settings">
      <div className="commerce-page-heading profile-page-heading">
        <p>Manage your personal details and food preferences.</p>
      </div>
      <form className="profile-form" onSubmit={save}>
        <section aria-labelledby="profile-personal-title" className="profile-section">
          <div className="profile-section-heading">
            <span className="profile-section-icon" aria-hidden="true">
              01
            </span>
            <div>
              <h2 id="profile-personal-title">Personal information</h2>
              <p>Your account and delivery details</p>
            </div>
          </div>
          <div className="profile-field-grid">
            <label className="profile-field profile-field-full">
              <span>Email address</span>
              <input autoComplete="email" readOnly type="email" value={user.email} />
              <small>Your sign-in email is managed by your account.</small>
            </label>
            <label className="profile-field">
              <span>Full name</span>
              <input
                autoComplete="name"
                maxLength={120}
                required
                value={form.name}
                onChange={(e) => changeForm({ ...form, name: e.target.value })}
              />
            </label>
            <label className="profile-field">
              <span>
                Phone number <em>Optional</em>
              </span>
              <input
                autoComplete="tel"
                maxLength={24}
                type="tel"
                value={form.phone ?? ""}
                onChange={(e) => changeForm({ ...form, phone: e.target.value || undefined })}
              />
              <small>Include your country code for the best delivery updates.</small>
            </label>
            <label className="profile-field">
              <span>City</span>
              <input
                autoComplete="address-level2"
                maxLength={120}
                required
                value={form.preferences.city}
                onChange={(e) => changeCity(e.target.value)}
              />
            </label>
            <label className="profile-field">
              <span>Street address</span>
              <input
                autoComplete="street-address"
                maxLength={240}
                required
                value={form.addresses[0]?.street ?? ""}
                onChange={(e) => changeStreet(e.target.value)}
              />
            </label>
          </div>
        </section>
        <section aria-labelledby="profile-food-title" className="profile-section">
          <div className="profile-section-heading">
            <span className="profile-section-icon" aria-hidden="true">
              02
            </span>
            <div>
              <h2 id="profile-food-title">Food preferences</h2>
              <p>Help Genie find food that feels right for you</p>
            </div>
          </div>
          <div className="profile-field-grid">
            <label className="profile-field profile-field-full">
              <span>Dietary preference</span>
              <select
                value={form.preferences.diet}
                onChange={(e) =>
                  changeForm({
                    ...form,
                    preferences: {
                      ...form.preferences,
                      diet: e.target.value as CustomerProfileInput["preferences"]["diet"],
                    },
                  })
                }
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-vegetarian</option>
              </select>
            </label>
            <fieldset className="profile-allergens profile-field-full">
              <legend>
                Allergens <span>Select all that apply</span>
              </legend>
              <div className="profile-allergen-grid">
                {commonAllergens.map((allergen) => (
                  <label className="profile-check" key={allergen}>
                    <input
                      checked={form.preferences.allergens.includes(allergen)}
                      onChange={(e) =>
                        changeForm({
                          ...form,
                          preferences: {
                            ...form.preferences,
                            allergens: e.target.checked
                              ? [...new Set([...form.preferences.allergens, allergen])]
                              : form.preferences.allergens.filter((item) => item !== allergen),
                          },
                        })
                      }
                      type="checkbox"
                    />
                    <span>
                      {allergen === "tree nuts"
                        ? "Tree nuts"
                        : allergen.charAt(0).toUpperCase() + allergen.slice(1)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </section>
        <section aria-labelledby="profile-budget-title" className="profile-section">
          <div className="profile-section-heading">
            <span className="profile-section-icon" aria-hidden="true">
              03
            </span>
            <div>
              <h2 id="profile-budget-title">Default food budget</h2>
              <p>Set a comfortable budget for your food recommendations</p>
            </div>
          </div>
          <label className="profile-field profile-budget-field">
            <span>Budget per order</span>
            <div className="profile-budget-input">
              <span aria-hidden="true">₹</span>
              <input
                aria-describedby="profile-budget-help"
                inputMode="decimal"
                max="1000000"
                min="1"
                required
                step="0.01"
                type="number"
                value={form.preferences.budget}
                onChange={(e) =>
                  changeForm({
                    ...form,
                    preferences: {
                      ...form.preferences,
                      budget: e.target.value === "" ? 0 : Number(e.target.value),
                    },
                  })
                }
              />
            </div>
            <small id="profile-budget-help">Enter an amount greater than ₹0.</small>
          </label>
        </section>
        {error && <Failure message={error} />}
        {saved && (
          <p className="profile-saved" role="status">
            <span aria-hidden="true">✓</span> Your profile has been saved.
          </p>
        )}
        <div className="profile-actions">
          <button
            className="commerce-button commerce-button-secondary"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Log out of your Twiggy Genie account?")) {
                logoutCustomer();
                setUser(null);
                setForm(emptyProfile);
                setSaved(false);
                setError("");
              }
            }}
            type="button"
          >
            Log out
          </button>
          <button
            className="commerce-button commerce-button-primary profile-save-button"
            disabled={busy}
            type="submit"
          >
            {busy ? (
              <>
                <span aria-hidden="true" className="profile-spinner" /> Saving changes…
              </>
            ) : (
              "Save profile"
            )}
          </button>
        </div>
      </form>
    </Page>
  );
}

function ProfileFields({
  form,
  setForm,
}: {
  form: CustomerProfileInput;
  setForm: (next: CustomerProfileInput) => void;
}) {
  return (
    <>
      <label className="profile-field">
        <span>Full name</span>
        <input
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </label>
      <label className="profile-field">
        <span>
          Phone number <em>Optional</em>
        </span>
        <input
          autoComplete="tel"
          type="tel"
          value={form.phone ?? ""}
          onChange={(e) => setForm({ ...form, phone: e.target.value || undefined })}
        />
      </label>
      <label className="profile-field">
        <span>City</span>
        <input
          required
          value={form.preferences.city}
          onChange={(e) =>
            setForm({
              ...form,
              preferences: { ...form.preferences, city: e.target.value },
              addresses: form.addresses.map((a) => ({ ...a, city: e.target.value })),
            })
          }
        />
      </label>
      <label className="profile-field">
        <span>Dietary preference</span>
        <select
          value={form.preferences.diet}
          onChange={(e) =>
            setForm({
              ...form,
              preferences: {
                ...form.preferences,
                diet: e.target.value as CustomerProfileInput["preferences"]["diet"],
              },
            })
          }
        >
          <option value="veg">Vegetarian</option>
          <option value="jain">Jain</option>
          <option value="eggetarian">Eggetarian</option>
          <option value="nonveg">Non-vegetarian</option>
        </select>
      </label>
      <fieldset className="profile-allergens">
        <legend>
          Allergens <span>Select all that apply</span>
        </legend>
        {[...new Set([...commonAllergens, ...form.preferences.allergens])].map((allergen) => (
          <label className="profile-check" key={allergen}>
            <input
              aria-label={`Allergen ${allergen}`}
              type="checkbox"
              checked={form.preferences.allergens.includes(allergen)}
              onChange={(e) =>
                setForm({
                  ...form,
                  preferences: {
                    ...form.preferences,
                    allergens: e.target.checked
                      ? [...new Set([...form.preferences.allergens, allergen])]
                      : form.preferences.allergens.filter((item) => item !== allergen),
                  },
                })
              }
            />
            {allergen === "tree nuts"
              ? "Tree nuts"
              : allergen.charAt(0).toUpperCase() + allergen.slice(1)}
          </label>
        ))}
      </fieldset>
      <label className="profile-field">
        <span>Budget per order (₹)</span>
        <input
          type="number"
          min="1"
          value={form.preferences.budget}
          onChange={(e) =>
            setForm({
              ...form,
              preferences: { ...form.preferences, budget: Number(e.target.value) },
            })
          }
        />
      </label>
    </>
  );
}
