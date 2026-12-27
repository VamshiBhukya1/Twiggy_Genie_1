import { useCallback, useEffect, useRef, useState } from "react";
import { evaluationProfileSchema } from "@twiggy/shared";
import type { EvaluationProfile } from "@twiggy/shared";
import { addRecommendationToCart, sendChatMessage } from "../../services/chatApi";
import {
  ApiRequestError,
  continueAsGuest,
  getCustomerUser,
  getStoredEvaluationProfile,
  loginCustomer,
  logoutCustomer,
  refreshCustomerSession,
  registerCustomer,
  saveGuestProfile,
  startDemoSession,
  updateCustomerProfile,
} from "../../services/apiClient";
import type { CustomerProfileInput, CustomerUser } from "../../services/apiClient";
import { getCart } from "../../services/commerceApi";
import type { ChatToolActivity, FoodRecommendation } from "../../types/chat";
import { ChatComposer } from "./ChatComposer";
import { ChatIcon } from "./ChatIcon";
import { ChatMessage, type ChatMessageData } from "./ChatMessage";
import { ChatSidebar } from "./ChatSidebar";
import { SuggestionPrompts } from "./SuggestionPrompts";
import { ToolActivityPanel } from "./ToolActivityPanel";
import { ProfileSettings } from "./ProfileSettings";
import { AccountDialog } from "./AccountDialog";

type AccountMode = "login" | "signup" | "profile";

function createMessageId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

export function ChatPage() {
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [toolActivities, setToolActivities] = useState<ChatToolActivity[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [cartItemCount, setCartItemCount] = useState(0);
  const [customerUser, setCustomerUser] = useState<CustomerUser | null>(getCustomerUser);
  const [isLoading, setIsLoading] = useState(false);
  const [apiConnected, setApiConnected] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profile, setProfile] = useState<EvaluationProfile>(getStoredEvaluationProfile);
  const [profileOpen, setProfileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(() =>
    new URLSearchParams(window.location.search).has("auth"),
  );
  const [accountMode, setAccountMode] = useState<AccountMode>(() => {
    const mode = new URLSearchParams(window.location.search).get("auth");
    return mode === "signup" ? "signup" : "login";
  });
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [notice, setNotice] = useState("");
  const conversationRef = useRef<HTMLDivElement>(null);
  const cartRefreshVersionRef = useRef(0);
  const refreshCartItemCount = useCallback(async () => {
    const version = ++cartRefreshVersionRef.current;
    const cart = await getCart();
    if (version === cartRefreshVersionRef.current) {
      setCartItemCount(cart.items.reduce((sum, item) => sum + item.quantity, 0));
    }
    return cart;
  }, []);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation && (messages.length > 0 || isLoading)) {
      conversation.scrollTo({ top: conversation.scrollHeight, behavior: "smooth" });
    }
  }, [isLoading, messages]);

  useEffect(() => {
    let active = true;
    void refreshCustomerSession()
      .then(async (user) => {
        if (!active) return;
        if (!user) {
          setCustomerUser(null);
          setCartItemCount(0);
          return;
        }
        setCustomerUser(user);
        const parsed = evaluationProfileSchema.safeParse({
          diet: user.preferences.diet,
          allergens: user.preferences.allergens,
          city: user.preferences.city,
          budget: user.preferences.budget,
        });
        if (parsed.success) setProfile(parsed.data);
        try {
          await refreshCartItemCount();
        } catch (error) {
          if (active)
            setAccountError(
              error instanceof Error ? error.message : "Could not refresh your cart.",
            );
        }
      })
      .catch((error: unknown) => {
        if (active)
          setAccountError(
            error instanceof Error ? error.message : "Could not verify your session.",
          );
      });
    return () => {
      active = false;
      cartRefreshVersionRef.current += 1;
    };
  }, [refreshCartItemCount]);

  const sendMessage = async (content: string) => {
    if (!content.trim() || isLoading) return;
    if (!customerUser) {
      setAccountMode("login");
      setAccountError(
        "Sign in to chat with Genie. Guest browsing does not create an evaluation token.",
      );
      setAccountOpen(true);
      return;
    }

    setMessages((current) => [
      ...current,
      {
        id: createMessageId(),
        role: "user",
        content: content.trim(),
      },
    ]);
    setIsLoading(true);
    setNotice("");

    try {
      const response = await sendChatMessage({
        conversationId,
        message: content.trim(),
      });
      setApiConnected(true);
      if (response.conversationId) setConversationId(response.conversationId);
      const activities = response.toolActivities ?? [];
      setToolActivities(activities);
      if (
        activities.some((activity) =>
          ["add_to_cart", "view_cart", "place_order"].includes(activity.toolName),
        )
      ) {
        try {
          await refreshCartItemCount();
        } catch (error) {
          setNotice(
            error instanceof Error
              ? `The chat succeeded, but the cart count could not be refreshed: ${error.message}`
              : "The chat succeeded, but the cart count could not be refreshed.",
          );
        }
      }
      setMessages((current) => [
        ...current,
        {
          id: createMessageId(),
          role: "assistant",
          content: response.assistantMessage,
          recommendations: response.recommendations,
          restaurants: response.restaurants,
        },
      ]);
    } catch (error) {
      setApiConnected(error instanceof ApiRequestError);
      const detail = error instanceof Error ? error.message : "An unexpected API error occurred.";
      setMessages((current) => [
        ...current,
        {
          id: createMessageId(),
          role: "assistant",
          content: `I couldn’t complete this request. ${detail} No order was placed by this chat interface.`,
          error: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const addToCart = async (recommendation: FoodRecommendation) => {
    await addRecommendationToCart(recommendation);
    await refreshCartItemCount();
  };

  const updateProfile = async (nextProfile: EvaluationProfile) => {
    setProfileSaving(true);
    setProfileError("");
    try {
      if (customerUser) {
        const updated = await updateCustomerProfile({
          name: customerUser.name,
          phone: customerUser.phone,
          preferences: nextProfile,
          addresses: customerUser.addresses,
        });
        setCustomerUser(updated);
      } else {
        await saveGuestProfile(nextProfile);
      }
      setProfile(nextProfile);
      setProfileOpen(false);
      setConversationId(null);
      setMessages([]);
      setToolActivities([]);
      if (customerUser) {
        try {
          await refreshCartItemCount();
        } catch {
          // Keep the existing count if this profile save cannot refresh the cart.
        }
      }
      setNotice("Your profile is saved. Genie will use these preferences for new searches.");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "The profile could not be saved.");
    } finally {
      setProfileSaving(false);
    }
  };

  const submitAccount = async (
    mode: AccountMode,
    input: CustomerProfileInput & { email?: string; password?: string },
  ) => {
    setAccountBusy(true);
    setAccountError("");
    try {
      let user: CustomerUser;
      if (mode === "login") {
        if (!input.email || !input.password) throw new Error("Email and password are required.");
        user = await loginCustomer(input.email, input.password);
      } else if (mode === "signup") {
        if (!input.email || !input.password) throw new Error("Email and password are required.");
        user = await registerCustomer({
          ...input,
          email: input.email,
          password: input.password,
        });
      } else {
        user = await updateCustomerProfile(input);
      }
      setCustomerUser(user);
      const parsedProfile = evaluationProfileSchema.safeParse({
        diet: user.preferences.diet,
        allergens: user.preferences.allergens,
        city: user.preferences.city,
        budget: user.preferences.budget,
      });
      if (!parsedProfile.success) {
        throw new Error("The customer profile contains an unsupported city or preference.");
      }
      setProfile(parsedProfile.data);
      setAccountOpen(false);
      setConversationId(null);
      setMessages([]);
      setToolActivities([]);
      await refreshCartItemCount();
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : "The account request failed.");
    } finally {
      setAccountBusy(false);
    }
  };

  const signOut = () => {
    cartRefreshVersionRef.current += 1;
    logoutCustomer();
    continueAsGuest();
    setCustomerUser(null);
    setCartItemCount(0);
    setAccountOpen(false);
    setConversationId(null);
    setMessages([]);
    setToolActivities([]);
  };

  const startGuestSession = () => {
    cartRefreshVersionRef.current += 1;
    continueAsGuest();
    setCustomerUser(null);
    setAccountOpen(false);
    setAccountError("");
  };

  const startHackathonDemo = async () => {
    setAccountBusy(true);
    setAccountError("");
    try {
      const user = await startDemoSession();
      setCustomerUser(user);
      const demoProfile = evaluationProfileSchema.safeParse({
        diet: user.preferences.diet,
        allergens: user.preferences.allergens,
        city: user.preferences.city,
        budget: user.preferences.budget,
      });
      if (!demoProfile.success) throw new Error("The demo profile contains unsupported preferences.");
      setProfile(demoProfile.data);
      setAccountOpen(false);
      setConversationId(null);
      setMessages([]);
      setToolActivities([]);
      await refreshCartItemCount();
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : "Could not start demo login.");
    } finally {
      setAccountBusy(false);
    }
  };

  return (
    <div className="chat-app-shell">
      {accountOpen && (
        <AccountDialog
          busy={accountBusy}
          error={accountError}
          initialMode={customerUser ? "profile" : accountMode}
          onClose={() => setAccountOpen(false)}
          onGuest={startGuestSession}
          onDemoLogin={() => void startHackathonDemo()}
          onLogout={signOut}
          onSubmit={(mode, input) => void submitAccount(mode, input)}
          user={customerUser}
        />
      )}
      {profileOpen && (
        <ProfileSettings
          error={profileError}
          initialProfile={profile}
          isSaving={profileSaving}
          onClose={() => {
            if (!profileSaving) {
              setProfileOpen(false);
              setProfileError("");
            }
          }}
          onSave={(nextProfile) => void updateProfile(nextProfile)}
        />
      )}
      <ChatSidebar
        cartItemCount={cartItemCount}
        userName={customerUser?.name ?? null}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onOpenProfile={() => {
          if (customerUser) {
            setAccountMode("profile");
            setAccountOpen(true);
          } else {
            setProfileOpen(true);
          }
        }}
        onOpenAccount={() => {
          setAccountMode(customerUser ? "profile" : "login");
          setAccountError("");
          setAccountOpen(true);
        }}
      />
      <main className="chat-main">
        <header className="chat-header">
          <div className="chat-header-leading">
            <button
              aria-expanded={sidebarOpen}
              aria-label={sidebarOpen ? "Close navigation" : "Open navigation"}
              className="chat-mobile-menu"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              type="button"
            >
              <ChatIcon name={sidebarOpen ? "close" : "menu"} />
            </button>
            <div className="chat-header-avatar" aria-hidden="true">
              ✦
            </div>
            <div className="chat-header-title">
              <div>
                <h1>Genie Chat</h1>
                <span className="chat-header-badge">BETA</span>
              </div>
              <p>
                <span
                  className={`online-indicator${apiConnected ? " is-connected" : " is-disconnected"}`}
                />
                Twiggy Genie <span className="chat-header-separator">·</span>
                {apiConnected ? "Commerce API connected" : "API not connected"}
              </p>
            </div>
          </div>
          <div className="chat-header-actions">
            <a className="activity-shortcut" href="#tool-activity">
              <ChatIcon name="sparkle" />
              <span>Tool activity</span>
              <span className="activity-count">{toolActivities.length}</span>
            </a>
            <button
              aria-label={`Edit ${profile.diet} profile in ${profile.city}`}
              className="chat-header-avatar-user"
              onClick={() => {
                if (customerUser) {
                  setAccountMode("profile");
                  setAccountOpen(true);
                } else {
                  setProfileOpen(true);
                }
              }}
              title="Food profile settings"
              type="button"
            >
              {profile.diet.charAt(0).toUpperCase()}
            </button>
          </div>
        </header>

        <div className="chat-main-columns">
          <section aria-label="Conversation with Twiggy Genie" className="chat-conversation-column">
            <div aria-live="polite" className="chat-feed" ref={conversationRef}>
              {messages.length === 0 ? (
                <div className="chat-welcome">
                  <div className="welcome-genie-mark" aria-hidden="true">
                    <span className="welcome-sparkle">✦</span>
                    <span className="welcome-face">
                      <i />
                      <i />
                      <b />
                    </span>
                    <span className="welcome-leaf">⌁</span>
                  </div>
                  <div className="welcome-kicker">YOUR FOOD COMPANION</div>
                  <h2>Hello! I&apos;m Twiggy Genie.</h2>
                  <p className="welcome-question">What would you like to eat today?</p>
                  <p className="welcome-subcopy">
                    Tell me what you’re craving and I’ll help you explore. You’re always in control.
                  </p>
                  <SuggestionPrompts disabled={isLoading} onSelect={sendMessage} />
                  <div className="empty-recommendations">
                    <div className="empty-recommendation-icon">
                      <ChatIcon name="sparkle" />
                    </div>
                    <div>
                      <strong>Your food picks will show up here</strong>
                      <p>Recommendations appear when the Commerce API is connected.</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="message-list">
                  {messages.map((message) => (
                    <ChatMessage key={message.id} message={message} onAddToCart={addToCart} />
                  ))}
                  {isLoading && (
                    <div
                      aria-label="Genie is responding"
                      className="chat-loading-row"
                      role="status"
                    >
                      <span aria-hidden="true" className="assistant-avatar">
                        ✦
                      </span>
                      <div className="loading-bubble">
                        <span />
                        <span />
                        <span />
                      </div>
                      <span className="loading-label">Genie is thinking</span>
                    </div>
                  )}
                  <div className="message-list-end" />
                </div>
              )}
            </div>

            {notice && (
              <div className="chat-notice" role="status">
                <span>{notice}</span>
                <button aria-label="Dismiss message" onClick={() => setNotice("")} type="button">
                  ×
                </button>
              </div>
            )}

            <ChatComposer disabled={isLoading} onSend={sendMessage} />
          </section>
          <ToolActivityPanel activities={toolActivities} />
        </div>
      </main>
    </div>
  );
}
