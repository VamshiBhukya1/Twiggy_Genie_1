import { useEffect, useState } from "react";
import { ChatPage } from "./components/chat/ChatPage";
import { GenieBrand } from "./components/GenieBrand";
import { RestaurantDiscoveryPage } from "./components/restaurants/RestaurantDiscoveryPage";
import { RestaurantMenuPage } from "./components/restaurants/RestaurantMenuPage";
import { CartPage, OrderDetailPage, OrdersPage, ProfilePage } from "./components/CommercePages";
import { getCustomerUser, logoutCustomer, refreshCustomerSession } from "./services/apiClient";
import type { CustomerUser } from "./services/apiClient";
import { RecommendationsSection } from "./components/recommendations/RecommendationsSection";

type IconName = "sparkle" | "shield" | "clock" | "heart" | "arrow" | "pin";

function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  const paths: Record<IconName, React.ReactNode> = {
    sparkle: (
      <>
        <path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" />
        <path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" />
      </>
    ),
    shield: (
      <>
        <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
    ),
    arrow: (
      <>
        <path d="M5 12h14" />
        <path d="m12 5 7 7-7 7" />
      </>
    ),
    pin: (
      <>
        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

const features: {
  icon: IconName;
  title: string;
  description: string;
  tone: string;
}[] = [
  {
    icon: "sparkle",
    title: "AI-Powered Ordering",
    description: "Tell Genie what you’re craving. Get thoughtful suggestions that fit the moment.",
    tone: "mint",
  },
  {
    icon: "shield",
    title: "Safe & Secure",
    description: "Your choices stay yours. Review every detail before anything is ever ordered.",
    tone: "peach",
  },
  {
    icon: "clock",
    title: "Fast Delivery",
    description: "Find options that work for your schedule, so good food is never far away.",
    tone: "lavender",
  },
  {
    icon: "heart",
    title: "Your Preferences",
    description: "Dietary needs, favorite flavors, and your budget help shape better picks.",
    tone: "butter",
  },
];

const steps = [
  {
    number: "01",
    title: "Tell Genie what you want",
    description: "A craving, a cuisine, a budget, or just what’s in your mood. Say it your way.",
  },
  {
    number: "02",
    title: "Explore your matches",
    description: "Genie helps narrow things down around your preferences and what matters to you.",
  },
  {
    number: "03",
    title: "Review, then enjoy",
    description: "Take a final look at your order. Nothing gets placed without your say-so.",
  },
];

function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const [customer, setCustomer] = useState<CustomerUser | null>(getCustomerUser());

  useEffect(() => {
    let active = true;
    void refreshCustomerSession()
      .then((user) => {
        if (active) setCustomer(user);
      })
      .catch(() => {
        if (active) setCustomer(getCustomerUser());
      });
    return () => {
      active = false;
    };
  }, []);

  const signOut = () => {
    if (!window.confirm("Log out of your Twiggy Genie account?")) return;
    logoutCustomer();
    setCustomer(null);
  };

  return (
    <div className="site-shell">
      <div className="announcement">
        <span className="announcement-sparkle" aria-hidden="true">
          ✦
        </span>
        Meet your new favorite food companion
        <a href="#how-it-works">
          See how it works <span aria-hidden="true">→</span>
        </a>
      </div>

      <header className="site-header">
        <div className="nav-wrap">
          <GenieBrand />
          <button
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className={`mobile-menu-toggle${menuOpen ? " is-open" : ""}`}
            onClick={() => setMenuOpen(!menuOpen)}
            type="button"
          >
            <span />
            <span />
          </button>
          <nav aria-label="Main navigation" className={`main-nav${menuOpen ? " nav-open" : ""}`}>
            <a className="nav-link active" href="#home" onClick={() => setMenuOpen(false)}>
              Home
            </a>
            <a className="nav-link" href="/restaurants" onClick={() => setMenuOpen(false)}>
              Restaurants
            </a>
            <a className="nav-link" href="#how-it-works" onClick={() => setMenuOpen(false)}>
              How it works
            </a>
            <a className="nav-link" href="#about" onClick={() => setMenuOpen(false)}>
              About
            </a>
            <a className="nav-link" href="/cart" onClick={() => setMenuOpen(false)}>
              Cart
            </a>
            <a className="nav-link" href="/orders" onClick={() => setMenuOpen(false)}>
              Orders
            </a>
            <a className="nav-link" href="/profile" onClick={() => setMenuOpen(false)}>
              Profile
            </a>
            <div className="mobile-nav-actions">
              {customer ? (
                <>
                  <span className="home-account-greeting">Hi, {customer.name.split(/\s+/)[0]}</span>
                  <button className="button button-quiet" onClick={signOut} type="button">
                    Log out
                  </button>
                </>
              ) : (
                <>
                  <a
                    className="button button-quiet"
                    href="/chat?auth=login"
                    onClick={() => setMenuOpen(false)}
                  >
                    Login
                  </a>
                  <a
                    className="button button-primary"
                    href="/chat?auth=signup"
                    onClick={() => setMenuOpen(false)}
                  >
                    Sign Up
                  </a>
                </>
              )}
            </div>
          </nav>
          <div className="desktop-nav-actions">
            {customer ? (
              <>
                <span className="home-account-greeting">Hi, {customer.name.split(/\s+/)[0]}</span>
                <a className="button button-quiet" href="/profile">
                  Profile
                </a>
                <button
                  className="button button-primary nav-signup"
                  onClick={signOut}
                  type="button"
                >
                  Log out
                </button>
              </>
            ) : (
              <a className="button button-quiet" href="/chat?auth=login">
                Login
              </a>
            )}
            <a
              className="button button-primary nav-signup"
              href="/chat?auth=signup"
              style={{ display: customer ? "none" : undefined }}
            >
              Sign Up <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </header>

      <main>
        <section aria-labelledby="hero-title" className="hero-section" id="home">
          <div className="hero-grid">
            <div className="hero-copy">
              <div className="eyebrow">
                <span className="eyebrow-dot" /> YOUR FOOD, YOUR WAY
              </div>
              <h1 id="hero-title">
                Twiggy
                <br />
                <span>Genie</span>
              </h1>
              <p className="hero-subtitle">Order food with the power of AI, over MCP.</p>
              <p className="hero-description">
                Just ask. We’ll find, customize and order your favorite food — safely and smartly.
              </p>
              <div className="hero-actions">
                <a className="button button-primary button-large" href="/chat">
                  Start Chatting <Icon name="arrow" />
                </a>
                <a className="button button-outline button-large" href="/restaurants">
                  Browse Restaurants
                </a>
              </div>
              <div className="hero-footnote">
                <span className="avatar-stack" aria-hidden="true">
                  <span className="avatar avatar-one">☺</span>
                  <span className="avatar avatar-two">✿</span>
                  <span className="avatar avatar-three">✦</span>
                </span>
                <span>A smarter way to satisfy a craving</span>
              </div>
            </div>

            <div aria-label="Twiggy Genie food assistant illustration" className="hero-art">
              <div className="art-glow" />
              <div className="art-orbit orbit-one" />
              <div className="art-orbit orbit-two" />
              <div className="food-photo-wrap">
                {heroImageFailed ? (
                  <div
                    aria-label="Meal image unavailable"
                    className="food-photo food-photo-fallback"
                    role="img"
                  >
                    <span aria-hidden="true">🥗</span>
                  </div>
                ) : (
                  <img
                    alt="A colorful fresh meal in a bowl"
                    className="food-photo"
                    fetchPriority="high"
                    onError={() => setHeroImageFailed(true)}
                    src="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1000&q=85"
                  />
                )}
                <div className="photo-caption">
                  <span className="caption-sparkle">✦</span> A little inspiration
                </div>
              </div>
              <div className="genie-bot-card">
                <div className="bot-face" aria-hidden="true">
                  <span className="bot-antenna" />
                  <span className="bot-eyes">
                    <i />
                    <i />
                  </span>
                  <span className="bot-smile" />
                </div>
                <div className="bot-message">
                  <span className="bot-status">
                    <i /> YOUR GENIE IS READY
                  </span>
                  <strong>What sounds good today?</strong>
                  <span className="bot-hint">A craving, a cuisine, anything!</span>
                </div>
                <span aria-hidden="true" className="bot-spark">
                  ✦
                </span>
              </div>
              <div aria-hidden="true" className="floating-note note-top">
                <span>✦</span> Made for your mood
              </div>
              <div aria-hidden="true" className="floating-note note-bottom">
                <span className="mini-leaf">⌁</span> Thoughtful picks, always
              </div>
              <span aria-hidden="true" className="art-sticker sticker-one">
                ✳
              </span>
              <span aria-hidden="true" className="art-sticker sticker-two">
                · · ·
              </span>
            </div>
          </div>
          <div aria-hidden="true" className="hero-bottom-curve" />
        </section>

        <section aria-label="A thoughtful way to order" className="trust-strip">
          <div className="trust-inner">
            <p>
              GOOD FOOD SHOULD FEEL <span>GOOD.</span>
            </p>
            <span className="trust-divider" />
            <div className="trust-point">
              <Icon name="shield" /> You’re always in control
            </div>
            <div className="trust-point">
              <Icon name="pin" /> Made for how you eat
            </div>
            <div className="trust-point">
              <Icon name="heart" /> A little more personal
            </div>
          </div>
        </section>

        <RecommendationsSection />

        <section
          aria-labelledby="features-title"
          className="features-section section-pad"
          id="about"
        >
          <div className="section-heading">
            <div className="eyebrow">
              <span className="eyebrow-dot" /> THE GOOD STUFF
            </div>
            <h2 id="features-title">
              Food ordering, with a <span>human touch.</span>
            </h2>
            <p>Useful smarts, thoughtful choices, and you in the driver’s seat.</p>
          </div>
          <div className="feature-grid">
            {features.map((feature) => (
              <article className="feature-card" key={feature.title}>
                <div className={`feature-icon ${feature.tone}`}>
                  <Icon name={feature.icon} />
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
                <a
                  aria-label={`Learn more about ${feature.title}`}
                  className="card-arrow"
                  href="#how-it-works"
                >
                  <Icon name="arrow" />
                </a>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="steps-title" className="steps-section" id="how-it-works">
          <div className="steps-wrap">
            <div className="steps-intro">
              <div className="eyebrow">
                <span className="eyebrow-dot" /> NICE AND SIMPLE
              </div>
              <h2 id="steps-title">
                Three little steps.
                <br />
                One <span>happy belly.</span>
              </h2>
              <p>
                From “I’m hungry” to “that was delicious” — Genie makes the in-between feel easy.
              </p>
              <a className="button button-primary" href="/chat">
                Meet your Genie <Icon name="arrow" />
              </a>
            </div>
            <div className="steps-list">
              {steps.map((step) => (
                <article className="step-card" key={step.number}>
                  <span className="step-number">{step.number}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                  <span aria-hidden="true" className="step-check">
                    ✓
                  </span>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          aria-labelledby="restaurants-title"
          className="discover-section section-pad"
          id="restaurants"
        >
          <div className="discover-card">
            <div className="discover-decoration" aria-hidden="true">
              <span>✦</span>
              <span>✳</span>
              <span>·</span>
            </div>
            <div className="discover-copy">
              <div className="eyebrow">
                <span className="eyebrow-dot" /> GOOD THINGS ARE COOKING
              </div>
              <h2 id="restaurants-title">
                Your next favorite
                <br />
                is <span>out there.</span>
              </h2>
              <p>
                Explore restaurant information and menus supplied by the Commerce API, with verified
                availability and preferences.
              </p>
              <a className="button button-primary" href="/restaurants">
                Explore with Genie <Icon name="arrow" />
              </a>
            </div>
            <div aria-hidden="true" className="discover-art">
              <div className="discover-plate">
                <span>✿</span>
              </div>
              <span className="discover-orbit">⌁</span>
              <div className="discover-badge">
                <Icon name="sparkle" />
                <span>
                  Something
                  <br />
                  delicious awaits
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer" id="footer">
        <div className="footer-main">
          <div className="footer-brand" id="footer-brand">
            <GenieBrand compact />
            <p>
              A little magic for your appetite.
              <br />
              Thoughtful food ordering starts here.
            </p>
          </div>
          <div className="footer-column">
            <h2>Explore</h2>
            <a href="#home">Home</a>
            <a href="/restaurants">Restaurants</a>
            <a href="#how-it-works">How it works</a>
          </div>
          <div className="footer-column">
            <h2>The Genie</h2>
            <a href="#about">About us</a>
            <a href="/chat">Start chatting</a>
            <a href="/chat?auth=signup">Create an account</a>
          </div>
          <div className="footer-note">
            <span className="footer-note-icon">✦</span>
            <p>
              Good food.
              <br />
              <strong>Good feeling.</strong>
            </p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Twiggy Genie. Made with a little extra care.</span>
          <span className="footer-made">
            A smarter bite, every time <span aria-hidden="true">✿</span>
          </span>
        </div>
      </footer>
    </div>
  );
}

export function App() {
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/chat") return <ChatPage />;
  if (pathname === "/cart") return <CartPage />;
  if (pathname === "/orders") return <OrdersPage />;
  if (pathname === "/profile") return <ProfilePage />;
  const orderPath = pathname.match(/^\/orders\/([^/]+)$/);
  if (orderPath) return <OrderDetailPage id={decodeURIComponent(orderPath[1])} />;
  if (pathname === "/restaurants") return <RestaurantDiscoveryPage />;
  const menuPath = pathname.match(/^\/restaurants\/([^/]+)$/);
  if (menuPath) {
    try {
      return <RestaurantMenuPage restaurantId={decodeURIComponent(menuPath[1])} />;
    } catch {
      return <RestaurantDiscoveryPage />;
    }
  }
  return <LandingPage />;
}
