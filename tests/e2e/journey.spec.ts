import { expect, test } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";

const apiUrl = "http://127.0.0.1:4140";
const controlUrl = "http://127.0.0.1:4142";
const defaultPassword = "E2E-Safe-Password-2026";

interface CustomerFixture {
  name: string;
  email: string;
  password: string;
  token: string;
  userId: string;
}

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${controlUrl}/reset`);
  expect(response.status()).toBe(204);
});

test("demo login enables editable voice input and response playback", async ({ page }) => {
  await page.addInitScript(() => {
    const voiceWindow = window as unknown as Window & {
      __fakeRecognition?: {
        onresult?: (event: {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        }) => void;
        onend?: () => void;
        start: () => void;
        stop: () => void;
      };
      __spokenText?: string;
      __speechCancelCount?: number;
    };
    class FakeSpeechRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult?: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror?: (event: { error: string }) => void;
      onend?: () => void;
      start() {
        voiceWindow.__fakeRecognition = this;
      }
      stop() {
        this.onend?.();
      }
    }
    class FakeSpeechSynthesisUtterance {
      lang = "";
      onend?: () => void;
      onerror?: () => void;
      constructor(public text: string) {}
    }
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: FakeSpeechRecognition,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: FakeSpeechSynthesisUtterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel() {
          voiceWindow.__speechCancelCount = (voiceWindow.__speechCancelCount ?? 0) + 1;
        },
        speak(utterance: FakeSpeechSynthesisUtterance) {
          voiceWindow.__spokenText = utterance.text;
        },
      },
    });
  });

  await page.goto("/chat?auth=login");
  await page.getByRole("button", { name: "Continue with demo user" }).click();
  await expect(page.getByRole("dialog", { name: "Welcome back" })).toBeHidden();
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ assistantMessage: "Your biryani is ready to explore." }),
    }),
  );
  const input = page.getByRole("textbox", { name: "Message Twiggy Genie" });
  await expect(input).toBeVisible();
  await page.getByRole("button", { name: "Start voice input" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Listening in English" })).toBeVisible();
  await page.evaluate(() => {
    const voiceWindow = window as unknown as {
      __fakeRecognition?: {
        onresult?: (event: {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        }) => void;
        onend?: () => void;
      };
    };
    voiceWindow.__fakeRecognition?.onresult?.({
      results: [{ 0: { transcript: "Find veg dosa" }, length: 1 }],
    });
    voiceWindow.__fakeRecognition?.onend?.();
  });
  await expect(input).toHaveValue("Find veg dosa");
  await input.fill("Find veg biryani");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator(".user-bubble").last()).toHaveText("Find veg biryani");
  await expect(page.locator(".assistant-bubble").last()).toHaveText("Your biryani is ready to explore.");
  const playButton = page.getByRole("button", { name: "Read response aloud" }).first();
  await expect(playButton).toBeVisible();
  await playButton.click();
  await expect(page.getByRole("button", { name: "Stop speaking response" }).first()).toBeVisible();
  const spokenText = await page.evaluate(
    () => (window as unknown as { __spokenText?: string }).__spokenText,
  );
  expect(spokenText).toBeTruthy();
  await page.getByRole("button", { name: "Stop speaking response" }).first().click();
  const cancelCount = await page.evaluate(
    () => (window as unknown as { __speechCancelCount?: number }).__speechCancelCount ?? 0,
  );
  expect(cancelCount).toBeGreaterThanOrEqual(2);
});

async function signupInUi(
  page: Page,
  options: { name?: string; email: string; password?: string; diet?: string; city?: string },
): Promise<void> {
  await page.goto("/chat?auth=signup");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Name").fill(options.name ?? "Twiggy E2E User");
  await page.getByLabel("Email").fill(options.email);
  await page.getByLabel("Password").fill(options.password ?? defaultPassword);
  await page.getByLabel("Diet").selectOption(options.diet ?? "veg");
  await page.getByRole("combobox", { name: "City" }).selectOption(options.city ?? "Hyderabad");
  await page.getByLabel("Allergen peanuts").check();
  await page.getByLabel("Allergen dairy").check();
  await page.getByLabel("Default budget (₹)").fill("1200");
  await page.getByLabel("Street address").fill("12 Test Street");
  await page.getByLabel("Delivery city").fill(options.city ?? "Hyderabad");
  await page.getByLabel("Delivery state").fill("Telangana");
  await page.getByLabel("Delivery postal code").fill("500001");
  await page.getByRole("dialog").getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeHidden();
  await expect(page.locator(".sidebar-user")).toContainText(options.name ?? "Twiggy E2E User");
}

async function loginInUi(page: Page, email: string, password = defaultPassword): Promise<void> {
  await page.goto("/chat?auth=login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("dialog").getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeHidden();
}

async function seedCustomer(
  request: APIRequestContext,
  options: { email: string; city?: string; coordinates?: boolean; name?: string },
): Promise<CustomerFixture> {
  const city = options.city ?? "Hyderabad";
  const response = await request.post(`${apiUrl}/api/auth/signup`, {
    data: {
      name: options.name ?? "Seeded E2E Customer",
      email: options.email,
      password: defaultPassword,
      preferences: { diet: "veg", allergens: [], city, budget: 100_000 },
      addresses: [
        {
          label: "default",
          street: "12 Test Street",
          city,
          ...(options.coordinates ? { lat: 17.385, lng: 78.4867 } : {}),
        },
      ],
    },
  });
  expect(response.status()).toBe(201);
  const body = await response.json();
  return {
    name: options.name ?? "Seeded E2E Customer",
    email: options.email,
    password: defaultPassword,
    token: body.token as string,
    userId: body.user.id as string,
  };
}

async function seedCart(request: APIRequestContext, token: string, quantity = 1): Promise<void> {
  const response = await request.post(`${apiUrl}/api/cart/items`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { restaurantId: "R004", dishId: "D0076", quantity },
  });
  expect(response.status()).toBe(201);
}

async function openSidebarAction(page: Page, action: "Cart" | "Orders"): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Chat navigation" });
  if (!(await nav.isVisible())) await page.getByRole("button", { name: "Open navigation" }).click();
  await nav.getByRole("link", { name: new RegExp(`^${action}`) }).click();
  await expect(
    page.getByRole("heading", { name: action === "Cart" ? "Your cart" : "My Orders" }),
  ).toBeVisible();
}

test.describe("A. Authentication", () => {
  test("signs up, logs out, and logs in through the account dialog", async ({ page }) => {
    const email = `auth-${Date.now()}@example.test`;
    await signupInUi(page, { email });
    await page.reload();
    await expect(page.locator(".sidebar-user")).toContainText("Twiggy E2E User");
    await page.getByRole("button", { name: "Close account settings" }).click();
    await page.getByRole("button", { name: "Open account" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.locator(".sidebar-user")).toContainText("Guest profile");

    await loginInUi(page, email);
    await expect(page.locator(".sidebar-user")).toContainText("Twiggy E2E User");
  });

  test("shows useful errors for invalid credentials and duplicate registration", async ({
    page,
  }) => {
    const email = `duplicate-${Date.now()}@example.test`;
    await signupInUi(page, { email });
    await page.getByRole("button", { name: "Open account" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/chat?auth=login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("incorrect-password");
    await page.getByRole("dialog").getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText("incorrect");

    await page.goto("/chat?auth=signup");
    await page.getByLabel("Name").fill("Duplicate E2E User");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(defaultPassword);
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByRole("combobox", { name: "City" }).selectOption("Hyderabad");
    await page.getByLabel("Default budget (₹)").fill("800");
    await page.getByLabel("Street address").fill("2 Duplicate Street");
    await page.getByLabel("Delivery city").fill("Hyderabad");
    await page.getByLabel("Delivery state").fill("Telangana");
    await page.getByLabel("Delivery postal code").fill("500001");
    await page.getByRole("dialog").getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("alert")).toContainText(/already|conflict|exists/i);
  });
});

test.describe("B. Profile", () => {
  test("creates and edits preferences/address, then reloads and verifies server persistence", async ({
    page,
    request,
  }) => {
    const email = `profile-${Date.now()}@example.test`;
    let token = "";
    page.on("response", async (response) => {
      if (response.url().endsWith("/api/auth/signup") && response.status() === 201) {
        token = (await response.json()).token as string;
      }
    });
    await signupInUi(page, { email, diet: "veg", city: "Hyderabad" });
    await expect.poll(() => token).not.toBe("");

    await page.getByRole("button", { name: "Edit veg profile in Hyderabad" }).click();
    await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
    await page.getByLabel("Diet").selectOption("jain");
    await page.getByRole("combobox", { name: "City" }).selectOption("Pune");
    await page.getByLabel("Allergen dairy").uncheck();
    await page.getByLabel("Allergen soy").check();
    await page.getByLabel("Default budget (₹)").fill("1800");
    await page.getByLabel("Street address").fill("99 Updated Road");
    await page.getByLabel("Delivery city").fill("Pune");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("heading", { name: "Your profile" })).toBeHidden();

    const persisted = await request.get(`${apiUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const persistedBody = await persisted.json();
    expect(persistedBody.user).toMatchObject({
      preferences: { diet: "jain", allergens: ["peanuts", "soy"], city: "Pune", budget: 1800 },
      addresses: [{ street: "99 Updated Road", city: "Pune" }],
    });
    expect(persistedBody.user.addresses[0]).not.toHaveProperty("lat");

    await page.reload();
    await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
    await expect(page.getByLabel("Diet")).toHaveValue("jain");
    await expect(page.getByRole("combobox", { name: "City" })).toHaveValue("Pune");
    await expect(page.getByLabel("Allergen peanuts")).toBeChecked();
    await expect(page.getByLabel("Allergen soy")).toBeChecked();
    await expect(page.getByLabel("Allergen dairy")).not.toBeChecked();
    await expect(page.getByLabel("Street address")).toHaveValue("99 Updated Road");
  });
});

test.describe("C. Restaurant discovery", () => {
  test("searches and filters by city, cuisine, vegetarian menu, price, and rating", async ({
    page,
  }) => {
    await page.goto("/restaurants");
    await expect(
      page.getByRole("heading", { name: "Find your next favourite meal." }),
    ).toBeVisible();
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.locator(".restaurant-filter-select select").nth(1).selectOption("Biryani");
    await page.getByLabel("Maximum budget").selectOption("2");
    await page.getByLabel("Minimum rating").selectOption("4");
    await page.getByLabel("Menu").selectOption("veg");
    await expect(page.getByRole("heading", { name: "Royal Corner 4" })).toBeVisible();
    await expect(page.locator(".restaurant-card")).not.toHaveCount(0);
    await expect(page.locator(".restaurant-card").first()).toContainText("Biryani");
    await expect(page.locator(".restaurant-card").first()).toContainText("Hyderabad");
  });

  test("home and local restaurant browsing never request an evaluation token", async ({ page }) => {
    const evaluationRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/eval/token")) evaluationRequests.push(request.url());
    });
    await page.goto("/");
    await page.goto("/restaurants");
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.locator(".restaurant-filter-select select").nth(1).selectOption("Biryani");
    await page.getByLabel("Maximum budget").selectOption("2");
    await page.getByLabel("Minimum rating").selectOption("4");
    await page.getByLabel("Menu").selectOption("veg");
    await expect(page.locator(".restaurant-card").first()).toBeVisible();
    const restaurantImage = page
      .locator(".restaurant-card")
      .filter({ has: page.getByRole("heading", { name: "Royal Corner 4" }) })
      .locator("img");
    await expect
      .poll(() =>
        restaurantImage.evaluate(
          (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
        ),
      )
      .toBe(true);
    expect(evaluationRequests).toEqual([]);
  });
});

test.describe("D. Cart", () => {
  test("keeps the same backend cart across Chat, Home, Cart, and browser refresh", async ({
    page,
    request,
  }) => {
    const fixture = await seedCustomer(request, { email: `cart-sync-${Date.now()}@example.test` });
    const menuResponse = await request.get(`${apiUrl}/api/restaurants/R004/menu?available=true`, {
      headers: { Authorization: `Bearer ${fixture.token}` },
    });
    expect(menuResponse.status()).toBe(200);
    const menu = (await menuResponse.json()) as { dishes: Array<{ id: string }> };
    const dishes = menu.dishes.slice(0, 2);
    expect(dishes).toHaveLength(2);
    for (const dish of dishes) {
      const added = await request.post(`${apiUrl}/api/cart/items`, {
        headers: { Authorization: `Bearer ${fixture.token}` },
        data: { restaurantId: "R004", dishId: dish.id, quantity: 1 },
      });
      expect(added.status()).toBe(201);
    }

    await loginInUi(page, fixture.email);
    await page.goto("/cart");
    await expect(page.locator(".cart-line")).toHaveCount(2);
    await page.reload();
    await expect(page.locator(".cart-line")).toHaveCount(2);

    await page.goto("/");
    await page.getByRole("link", { name: "Cart" }).click();
    await expect(page.locator(".cart-line")).toHaveCount(2);

    await page.goto("/chat");
    await openSidebarAction(page, "Cart");
    await expect(page.getByRole("article")).toHaveCount(2);
    const persisted = await request.get(`${apiUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${fixture.token}` },
    });
    expect((await persisted.json()).items).toHaveLength(2);
  });

  test("adds a dish from its real menu and verifies API cart total", async ({ page, request }) => {
    const fixture = await seedCustomer(request, { email: `menu-cart-${Date.now()}@example.test` });
    await loginInUi(page, fixture.email);
    await page.goto("/restaurants/R004");
    await expect(page.getByRole("heading", { name: "Menu at Royal Corner 4" })).toBeVisible();
    await page.getByLabel("Search menu dishes").fill("Paneer Biryani");
    await page.getByRole("button", { name: "Apply filters" }).click();
    const dish = page
      .locator(".dish-card")
      .filter({ hasText: "Paneer Biryani" })
      .filter({ hasText: "343" })
      .first();
    await expect(dish).toBeVisible();
    await dish.getByRole("button", { name: "Increase Paneer Biryani quantity" }).click();

    let bearerToken = "";
    page.on("request", async (browserRequest) => {
      if (browserRequest.url().endsWith("/api/cart/items") && browserRequest.method() === "POST") {
        bearerToken = (await browserRequest.allHeaders()).authorization ?? "";
      }
    });
    await dish.getByRole("button", { name: "Add to Cart" }).click();
    await expect(dish.getByRole("button", { name: "Added" })).toBeVisible();
    await expect.poll(() => bearerToken).toMatch(/^Bearer /);
    const cart = await request.get(`${apiUrl}/api/cart`, {
      headers: { Authorization: bearerToken },
    });
    const result = await cart.json();
    expect(result.items).toMatchObject([{ dish: { id: "D0076" }, quantity: 2 }]);
    expect(result.total).toBe(686);
  });

  test("updates, refreshes, and removes a customer cart through the cart dialog", async ({
    page,
    request,
  }) => {
    const fixture = await seedCustomer(request, { email: `cart-${Date.now()}@example.test` });
    await seedCart(request, fixture.token);
    await loginInUi(page, fixture.email);
    await openSidebarAction(page, "Cart");
    await expect(page.locator(".cart-summary .summary-total strong")).toContainText("343");
    await page.getByRole("button", { name: "Increase Paneer Biryani" }).click();
    await expect(page.locator(".cart-summary .summary-total strong")).toContainText("686");

    await page.reload();
    await expect(page.getByRole("heading", { name: "Your cart" })).toBeVisible();
    await expect(page.locator(".cart-summary .summary-total strong")).toContainText("686");
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(
      page.getByRole("heading", { name: "Your cart is taking a little breather" }),
    ).toBeVisible();
  });
});

test.describe("E. Ordering", () => {
  test("previews, requires an explicit click, places, tracks, and cancels an order", async ({
    page,
    request,
  }) => {
    const fixture = await seedCustomer(request, {
      email: `order-${Date.now()}@example.test`,
      coordinates: true,
    });
    await seedCart(request, fixture.token);
    await loginInUi(page, fixture.email);
    await openSidebarAction(page, "Cart");
    await page.getByRole("button", { name: "Proceed to checkout" }).click();
    const preview = page.locator(".checkout-review").filter({ hasText: "FINAL CHECK" });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("Review before placing");
    expect(
      (
        await request
          .get(`${apiUrl}/api/orders`, {
            headers: { Authorization: `Bearer ${fixture.token}` },
          })
          .then((response) => response.json())
      ).orders,
    ).toHaveLength(0);

    await preview.getByRole("button", { name: "Confirm and place order" }).click();
    await expect(page.getByRole("status")).toContainText("was placed.");
    await page.goto("/orders");
    await expect(page.getByRole("heading", { name: "My Orders" })).toBeVisible();
    const orderCard = page.locator("article").filter({ hasText: "Paneer Biryani" });
    await expect(orderCard).toContainText(/placed/i);
    await orderCard.getByRole("link", { name: "Track order" }).click();
    await expect(page.getByRole("heading", { name: "Delivery progress" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel order" }).click();
    await expect(page.getByText("This order was cancelled.")).toBeVisible();
  });
});

test.describe("F. Security", () => {
  test("guest UI gates checkout and protected cart/order API operations reject missing auth", async ({
    page,
  }) => {
    await page.goto("/chat");
    await openSidebarAction(page, "Cart");
    await expect(page.getByText("Sign in to view your cart.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Proceed to checkout" })).toBeHidden();
    const unauthenticatedCart = await page.evaluate(async (url) => {
      const response = await fetch(`${url}/api/cart`);
      return response.status;
    }, apiUrl);
    const unauthenticatedOrders = await page.evaluate(async (url) => {
      const response = await fetch(`${url}/api/orders`);
      return response.status;
    }, apiUrl);
    expect(unauthenticatedCart).toBe(401);
    expect(unauthenticatedOrders).toBe(401);
  });

  test("one user's cart and order never appear in another user's browser session", async ({
    page,
    request,
  }) => {
    const first = await seedCustomer(request, {
      email: `owner-${Date.now()}@example.test`,
      coordinates: true,
    });
    await seedCart(request, first.token);
    const previewResponse = await request.post(`${apiUrl}/api/orders/preview`, {
      headers: { Authorization: `Bearer ${first.token}` },
      data: {},
    });
    expect(previewResponse.status()).toBe(201);
    const preview = await previewResponse.json();
    const placement = await request.post(`${apiUrl}/api/orders`, {
      headers: { Authorization: `Bearer ${first.token}` },
      data: { confirmationId: preview.confirmationId, confirmed: true },
    });
    expect(placement.status()).toBe(201);

    const second = await seedCustomer(request, { email: `other-${Date.now()}@example.test` });
    await seedCart(request, second.token);
    await loginInUi(page, second.email);
    await openSidebarAction(page, "Cart");
    await expect(page.locator(".cart-summary .summary-total strong")).toContainText("343");
    await page.goto("/orders");
    await expect(
      page.getByRole("heading", { name: "Your next favorite meal is out there" }),
    ).toBeVisible();
    await expect(page.getByText(preview.order?.id ?? "non-owner-order-id")).toBeHidden();
  });
});
