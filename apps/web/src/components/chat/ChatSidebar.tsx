import { GenieBrand } from "../GenieBrand";
import { ChatIcon, type ChatIconName } from "./ChatIcon";

interface ChatSidebarProps {
  cartItemCount: number;
  userName: string | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenProfile: () => void;
  onOpenAccount: () => void;
}

const sidebarItems: {
  label: string;
  icon: ChatIconName;
  href?: string;
  action?: "profile";
}[] = [
  { label: "Home", icon: "home", href: "/" },
  { label: "Genie Chat", icon: "chat", href: "/chat" },
  { label: "Restaurants", icon: "restaurant", href: "/restaurants" },
  { label: "Cart", icon: "cart", href: "/cart" },
  { label: "Orders", icon: "orders", href: "/orders" },
  { label: "Profile", icon: "profile", action: "profile" },
];

export function ChatSidebar({
  cartItemCount,
  userName,
  isOpen,
  onClose,
  onOpenProfile,
  onOpenAccount,
}: ChatSidebarProps) {
  return (
    <>
      {isOpen && (
        <button
          aria-label="Close navigation"
          className="chat-sidebar-backdrop"
          onClick={onClose}
          type="button"
        />
      )}
      <aside className={`chat-sidebar${isOpen ? " chat-sidebar-open" : ""}`}>
        <div className="chat-sidebar-brand">
          <GenieBrand compact homeHref="/" />
          <button
            aria-label="Close navigation"
            className="chat-sidebar-close"
            onClick={onClose}
            type="button"
          >
            <ChatIcon name="close" />
          </button>
        </div>
        <div className="sidebar-workspace-label">YOUR SPACE</div>
        <nav aria-label="Chat navigation" className="chat-sidebar-nav">
          {sidebarItems.map((item) => {
            const content = (
              <>
                <ChatIcon name={item.icon} className="sidebar-nav-icon" />
                <span>{item.label}</span>
                {item.label === "Cart" && (
                  <span className="sidebar-cart-count">{cartItemCount}</span>
                )}
              </>
            );

            return item.href ? (
              <a
                aria-current={item.label === "Genie Chat" ? "page" : undefined}
                className={`sidebar-nav-item${item.label === "Genie Chat" ? " selected" : ""}`}
                href={item.href}
                key={item.label}
                onClick={onClose}
              >
                {content}
              </a>
            ) : (
              <button
                className="sidebar-nav-item"
                key={item.label}
                onClick={() => {
                  onClose();
                  onOpenProfile();
                }}
                type="button"
              >
                {content}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-safety-card">
          <span className="safety-card-icon">
            <ChatIcon name="shield" />
          </span>
          <strong>Your choice, always.</strong>
          <p>Genie will never place an order without your confirmation.</p>
        </div>
        <div className="sidebar-user">
          <span aria-hidden="true" className="sidebar-user-avatar">
            G
          </span>
          <span>
            <strong>{userName ?? "Guest"}</strong>
            <small>{userName ? "Customer account" : "Guest profile"}</small>
          </span>
          <button
            aria-label={userName ? "Open account" : "Sign in or create account"}
            className="sidebar-user-menu"
            onClick={onOpenAccount}
            type="button"
          >
            {userName ? "···" : "Sign in"}
          </button>
        </div>
      </aside>
    </>
  );
}
