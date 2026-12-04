import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

export function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    if (Platform.OS !== "web" || typeof document === "undefined")
      return () => sub.remove();
    const update = () => setActive(document.visibilityState !== "hidden");
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      sub.remove();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return active;
}
