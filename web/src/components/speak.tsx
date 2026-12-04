import { TranslatedText } from "./translated-text";
import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { Button } from "./ui/button";

export function Speak({ text }: { text: string }) {
  const { locale } = useLanguage();
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      window.speechSynthesis?.cancel();
    },
    [text],
  );
  if (!("speechSynthesis" in window))
    return (
      <small>
        <TranslatedText text={"Speech is not supported by this browser."} />
      </small>
    );
  function play() {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    const language = locale === "ur" ? "ur-PK" : "en-PK";
    const voice = voices.find((value) =>
      value.lang.startsWith(language.slice(0, 2)),
    );
    if (locale === "ur" && !voice) {
      setError("Install an Urdu voice in your device's speech settings.");
      return;
    }
    setError("");
    const message = new SpeechSynthesisUtterance(text.slice(0, 4000));
    message.lang = language;
    if (voice) message.voice = voice;
    message.onend = () => setSpeaking(false);
    message.onerror = () => {
      setSpeaking(false);
      setError("Speech is unavailable on this device.");
    };
    window.speechSynthesis.cancel();
    setSpeaking(true);
    window.speechSynthesis.speak(message);
  }
  return (
    <div>
      <Button type="button" variant="outline" onClick={play}>
        {speaking ? "Stop reading" : "Read aloud"}
      </Button>
      <small>
        {" "}
        <TranslatedText text={"Uses your device's speech service."} leading />
      </small>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
