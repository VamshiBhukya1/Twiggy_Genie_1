import { useEffect, useRef, useState } from "react";
import { ChatIcon } from "./ChatIcon";

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const speechWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

export function ChatComposer({
  disabled,
  onSend,
}: {
  disabled: boolean;
  onSend: (message: string) => void;
}) {
  const [value, setValue] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [voiceSupported] = useState(() => Boolean(getSpeechRecognitionConstructor()));
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
    },
    [],
  );

  const toggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) {
      setVoiceError("Voice input is not supported in this browser.");
      return;
    }

    setVoiceError("");
    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) setValue(transcript);
    };
    recognition.onerror = (event) => {
      const errors: Record<string, string> = {
        "not-allowed": "Microphone access was denied. Allow microphone access to use voice input.",
        "service-not-allowed": "Microphone access was denied. Allow microphone access to use voice input.",
        "audio-capture": "No microphone was found. Connect a microphone and try again.",
        "no-speech": "No speech was detected. Try again.",
      };
      setVoiceError(errors[event.error] ?? "Voice input failed. Please try again.");
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceError("Voice input could not start. Check microphone access and try again.");
    }
  };

  const send = () => {
    const message = value.trim();
    if (!message || disabled) return;
    onSend(message);
    setValue("");
  };

  return (
    <div className="chat-composer-wrap">
      <form
        className="chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label className="visually-hidden" htmlFor="chat-message-input">
          Message Twiggy Genie
        </label>
        <textarea
          autoComplete="off"
          disabled={disabled}
          id="chat-message-input"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          placeholder="Ask Genie what you’re craving..."
          rows={1}
          value={value}
        />
        <button
          aria-label={isListening ? "Stop voice input" : "Start voice input"}
          aria-pressed={isListening}
          className={`chat-voice-button${isListening ? " is-listening" : ""}`}
          disabled={disabled || !voiceSupported}
          onClick={toggleVoiceInput}
          title={voiceSupported ? "Speak in English" : "Voice input is not supported in this browser"}
          type="button"
        >
          {isListening ? <ChatIcon name="stop" /> : <ChatIcon name="microphone" />}
        </button>
        <button
          aria-label="Send message"
          className="chat-send-button"
          disabled={disabled || value.trim().length === 0}
          type="submit"
        >
          <ChatIcon name="send" />
        </button>
      </form>
      {(isListening || voiceError || !voiceSupported) && (
        <div className={`chat-voice-status${voiceError ? " has-error" : ""}`} role="status">
          {isListening
            ? "Listening in English…"
            : voiceError || "Voice input is not supported in this browser."}
        </div>
      )}
      <div className="composer-footnote">
        <span>
          <kbd>Enter</kbd> to send <span className="composer-dot">·</span> <kbd>Shift + Enter</kbd>{" "}
          for a new line
        </span>
        <span className="composer-safety">
          <ChatIcon name="shield" /> You’re always in control
        </span>
      </div>
    </div>
  );
}
