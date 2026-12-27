import { useState } from "react";
import { geocodeCustomerAddress } from "../../services/apiClient";
import type { CustomerAddress, CustomerProfileInput, CustomerUser, GeocodedLocation } from "../../services/apiClient";

type AccountMode = "login" | "signup" | "profile";

const cities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const diets = ["veg", "jain", "eggetarian", "nonveg"] as const;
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

export function AccountDialog({
  user,
  initialMode,
  busy,
  error,
  onClose,
  onSubmit,
  onLogout,
  onGuest,
  onDemoLogin,
}: {
  user: CustomerUser | null;
  initialMode: AccountMode;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (
    mode: AccountMode,
    input: CustomerProfileInput & { email?: string; password?: string },
  ) => void;
  onLogout: () => void;
  onGuest: () => void;
  onDemoLogin: () => void;
}) {
  const [mode, setMode] = useState<AccountMode>(initialMode);
  const address: CustomerAddress | undefined = user?.addresses[0];
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState("");
  const [diet, setDiet] = useState<CustomerProfileInput["preferences"]["diet"]>(
    user?.preferences.diet ?? "veg",
  );
  const [allergens, setAllergens] = useState(user?.preferences.allergens ?? []);
  const [city, setCity] = useState(user?.preferences.city ?? "Bengaluru");
  const [budget, setBudget] = useState(String(user?.preferences.budget ?? 500));
  const [street, setStreet] = useState(address?.street ?? "");
  const [addressCity, setAddressCity] = useState(address?.city ?? city);
  const [addressState, setAddressState] = useState(address?.state ?? "");
  const [postalCode, setPostalCode] = useState(address?.postalCode ?? "");
  const [locations, setLocations] = useState<GeocodedLocation[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<GeocodedLocation | null>(
    address?.lat !== undefined && address.lng !== undefined
      ? { formattedAddress: [address.street, address.city, address.state, address.postalCode].filter(Boolean).join(", "), lat: address.lat, lng: address.lng }
      : null,
  );
  const [locationConfirmed, setLocationConfirmed] = useState(
    address?.lat !== undefined && address.lng !== undefined,
  );
  const [geocoding, setGeocoding] = useState(false);
  const [geocodingError, setGeocodingError] = useState("");
  const [validationError, setValidationError] = useState("");

  const addressChanged = () => {
    setSelectedLocation(null);
    setLocationConfirmed(false);
    setLocations([]);
    setGeocodingError("");
  };

  const findDeliveryLocation = async () => {
    if (!street.trim() || !addressCity.trim() || !addressState.trim() || !postalCode.trim()) {
      setGeocodingError("Enter the full address, city, state, and postal code to find it on the map.");
      return;
    }
    setGeocoding(true);
    setGeocodingError("");
    setSelectedLocation(null);
    setLocationConfirmed(false);
    try {
      const results = await geocodeCustomerAddress({
        street: street.trim(),
        city: addressCity.trim(),
        state: addressState.trim(),
        postalCode: postalCode.trim(),
      });
      setLocations(results);
      if (results.length === 0) setGeocodingError("We couldn't find this address. Check the details or try a nearby landmark.");
    } catch (lookupError) {
      setGeocodingError(lookupError instanceof Error ? lookupError.message : "Address lookup failed. Please try again.");
    } finally {
      setGeocoding(false);
    }
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode === "login") {
      onSubmit(mode, {
        name: "",
        email,
        password,
        preferences: { diet, allergens: [], city, budget: 1 },
        addresses: [],
      });
      return;
    }

    const parsedBudget = Number(budget);
    if (!name.trim() || !Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      setValidationError("Enter your name and a valid default budget.");
      return;
    }
    let addresses: CustomerAddress[] = user?.addresses ?? [];
    if (street.trim()) {
      if (!addressCity.trim() || (mode === "signup" && (!addressState.trim() || !postalCode.trim()))) {
        setValidationError("Enter the full delivery city, state, and postal code.");
        return;
      }
      if (selectedLocation && !locationConfirmed) {
        setValidationError("Open the selected pin on the map and confirm it before saving.");
        return;
      }
      addresses = [
        {
          label: "default",
          street: street.trim(),
          city: addressCity.trim(),
          ...(addressState.trim() ? { state: addressState.trim() } : {}),
          ...(postalCode.trim() ? { postalCode: postalCode.trim() } : {}),
          ...(selectedLocation ? { lat: selectedLocation.lat, lng: selectedLocation.lng } : {}),
        },
        ...(user?.addresses.slice(1) ?? []),
      ];
    } else if (mode === "signup" && addresses.length === 0) {
      setValidationError("Add a delivery address to create your customer account.");
      return;
    }
    setValidationError("");
    onSubmit(mode, {
      name: name.trim(),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(mode === "signup" ? { email, password } : {}),
      preferences: {
        diet,
        allergens,
        city,
        budget: parsedBudget,
      },
      addresses,
    });
  };

  return (
    <div className="account-dialog-backdrop">
      <section
        aria-labelledby="account-dialog-title"
        aria-modal="true"
        className="account-dialog"
        role="dialog"
      >
        <div className="account-dialog-header">
          <div className="account-dialog-heading">
            <p className="account-dialog-kicker">
              <span aria-hidden="true">✦</span> Twiggy Genie account
            </p>
            <h2 id="account-dialog-title">
              {mode === "login"
                ? "Welcome back"
                : mode === "signup"
                  ? "Create your account"
                  : "Your profile"}
            </h2>
            <p className="account-dialog-description">
              {mode === "login"
                ? "Sign in to pick up where you left off."
                : mode === "signup"
                  ? "A few details help us find food that feels just right."
                  : "Keep your food preferences and delivery details up to date."}
            </p>
          </div>
          <button
            aria-label="Close account settings"
            className="account-dialog-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        <form className="account-form" onSubmit={submit}>
          {mode !== "login" && (
            <label className="account-field">
              Name
              <input
                autoComplete="name"
                className="account-input"
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
          )}
          {mode !== "login" && (
            <label className="account-field">
              Phone (optional)
              <input
                autoComplete="tel"
                className="account-input"
                onChange={(event) => setPhone(event.target.value)}
                type="tel"
                value={phone}
              />
            </label>
          )}
          {mode !== "profile" && (
            <label className="account-field">
              Email
              <input
                autoComplete="email"
                className="account-input"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
          )}
          {mode === "profile" && user && (
            <p className="account-field">
              Email <strong>{user.email}</strong>
            </p>
          )}
          {mode !== "profile" && (
            <label className="account-field">
              Password
              <input
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                className="account-input"
                minLength={mode === "signup" ? 12 : 1}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
              {mode === "signup" && (
                <span className="account-field-hint">Use at least 12 characters.</span>
              )}
            </label>
          )}
          {mode !== "login" && (
            <>
              <div className="account-field-grid">
                <label className="account-field">
                  Diet
                  <select
                    className="account-input"
                    onChange={(event) => setDiet(event.target.value as typeof diet)}
                    value={diet}
                  >
                    {diets.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="account-field">
                  City
                  <select
                    className="account-input"
                    onChange={(event) => setCity(event.target.value)}
                    value={city}
                  >
                    {cities.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
              </div>
              <fieldset className="account-address-fieldset">
                <legend>Allergens</legend>
                {[...new Set([...commonAllergens, ...allergens])].map((allergen) => (
                  <label className="account-allergen-option" key={allergen}>
                    <input
                      aria-label={`Allergen ${allergen}`}
                      checked={allergens.includes(allergen)}
                      onChange={(event) =>
                        setAllergens((current) =>
                          event.target.checked
                            ? [...new Set([...current, allergen])]
                            : current.filter((item) => item !== allergen),
                        )
                      }
                      type="checkbox"
                    />
                    {allergen}
                  </label>
                ))}
              </fieldset>
              <label className="account-field">
                Default budget (₹)
                <input
                  className="account-input"
                  min="1"
                  onChange={(event) => setBudget(event.target.value)}
                  required
                  type="number"
                  value={budget}
                />
              </label>
              <fieldset className="account-address-fieldset">
                <legend>Default delivery address</legend>
                <input
                  aria-label="Street address"
                  className="account-input"
                  onChange={(event) => { setStreet(event.target.value); addressChanged(); }}
                  placeholder="Address line (street, building, flat)"
                  required={mode === "signup"}
                  value={street}
                />
                <input
                  aria-label="Delivery city"
                  className="account-input"
                  onChange={(event) => { setAddressCity(event.target.value); addressChanged(); }}
                  placeholder="Delivery city"
                  required={mode === "signup"}
                  value={addressCity}
                />
                <input
                  aria-label="Delivery state"
                  className="account-input"
                  onChange={(event) => { setAddressState(event.target.value); addressChanged(); }}
                  placeholder="State"
                  required={mode === "signup"}
                  value={addressState}
                />
                <input
                  aria-label="Delivery postal code"
                  autoComplete="postal-code"
                  className="account-input"
                  onChange={(event) => { setPostalCode(event.target.value); addressChanged(); }}
                  placeholder="Postal code"
                  required={mode === "signup"}
                  value={postalCode}
                />
                <button className="account-submit" disabled={geocoding} onClick={findDeliveryLocation} type="button">
                  {geocoding ? "Finding location…" : "Find delivery location"}
                </button>
                {selectedLocation ? (
                  <div className="account-address-hint" role="status">
                    <strong>{locationConfirmed ? "Location verified for ETA" : "Confirm this pin on the map"}</strong>
                    <p>{selectedLocation.formattedAddress}</p>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${selectedLocation.lat},${selectedLocation.lng}`}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Open this pin in Google Maps
                    </a>
                    {!locationConfirmed ? (
                      <button className="account-mode-toggle" onClick={() => setLocationConfirmed(true)} type="button">
                        I confirmed this delivery pin
                      </button>
                    ) : null}
                    <button className="account-mode-toggle" onClick={() => { setSelectedLocation(null); setLocations([]); setLocationConfirmed(false); }} type="button">
                      Update delivery location
                    </button>
                  </div>
                ) : null}
                {locations.map((location) => (
                  <button
                    className="account-mode-toggle"
                    key={`${location.lat},${location.lng}`}
                    onClick={() => { setSelectedLocation(location); setLocationConfirmed(false); }}
                    type="button"
                  >
                    Select map location: {location.formattedAddress}
                  </button>
                ))}
                {geocodingError ? <p className="account-error" role="alert">{geocodingError}</p> : null}
                <p className="account-address-hint">
                  Address lookup sends these details to Google Maps. Choose a result and confirm its pin; browser location sharing is optional.
                </p>
              </fieldset>
            </>
          )}
          {(validationError || error) && (
            <p className="account-error" role="alert">
              {validationError || error}
            </p>
          )}
          <button className="account-submit" disabled={busy} type="submit">
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : mode === "signup"
                  ? "Create account"
                  : "Save profile"}
          </button>
        </form>

        <div className="account-dialog-footer">
          {user ? (
            <button className="account-signout" onClick={onLogout} type="button">
              Sign out
            </button>
          ) : (
            <>
              <button
                className="account-mode-toggle"
                onClick={() => {
                  setMode(mode === "login" ? "signup" : "login");
                  setValidationError("");
                }}
                type="button"
              >
                {mode === "login" ? "Create an account" : "Already have an account? Sign in"}
              </button>
              <button className="account-guest-button" onClick={onGuest} type="button">
                Continue as guest
              </button>
              {mode === "login" && (
                <button
                  className="account-demo-button"
                  disabled={busy}
                  onClick={onDemoLogin}
                  type="button"
                >
                  Continue with demo user
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
