import { ChatIcon } from "./ChatIcon";

const prompts = [
  "Find vegetarian food under ₹300.",
  "Show restaurants near me.",
  "Find Jain-friendly meals.",
  "Suggest dinner without peanuts.",
];

export function SuggestionPrompts({
  disabled,
  onSelect,
}: {
  disabled: boolean;
  onSelect: (prompt: string) => void;
}) {
  return (
    <div className="chat-suggestions">
      {prompts.map((prompt, index) => (
        <button
          className="suggestion-chip"
          disabled={disabled}
          key={prompt}
          onClick={() => onSelect(prompt)}
          type="button"
        >
          <span aria-hidden="true" className={`suggestion-mark suggestion-mark-${index}`}>
            {index === 0 ? "✿" : index === 1 ? "⌖" : index === 2 ? "◌" : "✦"}
          </span>
          {prompt}
          <ChatIcon name="send" className="suggestion-arrow" />
        </button>
      ))}
    </div>
  );
}
