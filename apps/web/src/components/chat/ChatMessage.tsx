import { useEffect, useState } from "react";
import type { Restaurant } from "@twiggy/shared";
import type { FoodRecommendation } from "../../types/chat";
import { RestaurantCard } from "../restaurants/RestaurantCard";
import { RecommendationCard } from "./RecommendationCard";
import { ChatIcon } from "./ChatIcon";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant";
  content: string;
  error?: boolean;
  recommendations?: FoodRecommendation[];
  restaurants?: Restaurant[];
}

export function ChatMessage({
  message,
  onAddToCart,
}: {
  message: ChatMessageData;
  onAddToCart: (recommendation: FoodRecommendation) => Promise<void>;
}) {
  const isUser = message.role === "user";
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const speechSupported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window;

  useEffect(
    () => () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    },
    [],
  );

  const toggleSpeech = () => {
    if (!speechSupported) {
      setSpeechError("Voice playback is not supported in this browser.");
      return;
    }
    setSpeechError("");
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message.content);
    utterance.lang = "en-US";
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => {
      setIsSpeaking(false);
      setSpeechError("Voice playback could not be completed.");
    };
    window.speechSynthesis.speak(utterance);
    setIsSpeaking(true);
  };

  return (
    <article className={`chat-message-row${isUser ? " user-message-row" : ""}`}>
      {!isUser && (
        <span aria-hidden="true" className="assistant-avatar">
          ✦
        </span>
      )}
      <div className={`chat-message-content${isUser ? " user-message-content" : ""}`}>
        {!isUser && (
          <div className="message-author">
            Twiggy Genie <span className="message-genie-tag">GENIE</span>
          </div>
        )}
        {isUser && <div className="message-author user-message-author">You</div>}
        <div
          className={`message-bubble ${isUser ? "user-bubble" : "assistant-bubble"}${message.error ? " error-bubble" : ""}`}
        >
          {message.content}
        </div>
        {!isUser && (
          <div className="chat-speech-controls">
            <button
              aria-label={isSpeaking ? "Stop speaking response" : "Read response aloud"}
              className="chat-speech-button"
              disabled={!speechSupported}
              onClick={toggleSpeech}
              title={speechSupported ? undefined : "Voice playback is not supported in this browser"}
              type="button"
            >
              <ChatIcon name={isSpeaking ? "stop" : "speaker"} />
              {isSpeaking ? "Stop speaking" : "Listen"}
            </button>
            {speechError && <span role="status">{speechError}</span>}
          </div>
        )}
        {message.recommendations && message.recommendations.length > 0 && (
          <div className="recommendation-grid">
            {message.recommendations.map((recommendation) => (
              <RecommendationCard
                key={`${recommendation.restaurantId}-${recommendation.dishId}`}
                onAddToCart={onAddToCart}
                recommendation={recommendation}
              />
            ))}
          </div>
        )}
        {message.restaurants && message.restaurants.length > 0 && (
          <div className="restaurant-grid chat-restaurant-grid">
            {message.restaurants.map((restaurant) => (
              <RestaurantCard key={restaurant.id} restaurant={restaurant} />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
