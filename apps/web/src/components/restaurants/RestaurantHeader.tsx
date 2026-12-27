import { useEffect, useState } from "react";
import { GenieBrand } from "../GenieBrand";
import { ChatIcon } from "../chat/ChatIcon";
import { getCart } from "../../services/commerceApi";
import { getCustomerUser, hasCustomerSession } from "../../services/apiClient";

export function RestaurantHeader({ activePage: _activePage }: { activePage: "restaurants" }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const loggedIn = hasCustomerSession();
  const customer = getCustomerUser();
  useEffect(() => {
    if (!hasCustomerSession()) return;
    void getCart()
      .then((cart) => setCartCount(cart.items.reduce((sum, item) => sum + item.quantity, 0)))
      .catch(() => setCartCount(0));
  }, []);
  const links = [
    { label: "Home", href: "/" },
    { label: "Genie Chat", href: "/chat" },
    { label: "Discover", href: "/restaurants" },
    { label: `My Cart${cartCount ? ` (${cartCount})` : ""}`, href: "/cart" },
    { label: "My Orders", href: "/orders" },
    ...(loggedIn ? [{ label: customer?.name ? customer.name.split(" ")[0] : "Account", href: "/profile" }] : [
      { label: "Login", href: "/chat?auth=login" },
      { label: "Sign up", href: "/chat?auth=signup" },
    ]),
  ];
  return (
    <header className="restaurant-site-header">
      <div className="restaurant-header-inner">
        <GenieBrand homeHref="/" />
        <button
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          className="restaurant-menu-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
          type="button"
        >
          <ChatIcon name={menuOpen ? "close" : "menu"} />
        </button>
        <nav
          aria-label="Main navigation"
          className={`restaurant-main-nav${menuOpen ? " restaurant-nav-open" : ""}`}
        >
          {links.map((link) => (
            <a
              className={`restaurant-nav-link${link.href === "/restaurants" ? " active" : ""}`}
              href={link.href}
              key={link.href}
              onClick={() => setMenuOpen(false)}
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
