import { TranslatedText } from "./translated-text";
import { useEffect, useState } from "react";
import { BrandMark } from "./brand";

export function StartupLoader() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let active = true;
    const started = performance.now();
    const logo = new Image();
    logo.src = "/selleros-mark.png";
    const mediaReady = logo.decode?.().catch(() => {}) ?? Promise.resolve();
    let timer: number;
    const deadline = window.setTimeout(() => active && setVisible(false), 1800);
    void Promise.all([mediaReady, document.fonts?.ready]).then(() => {
      timer = window.setTimeout(
        () => active && setVisible(false),
        Math.max(0, 420 - (performance.now() - started)),
      );
    });
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(deadline);
    };
  }, []);
  if (!visible) return null;
  return (
    <div className="startup-loader" role="status" aria-live="polite">
      <div className="startup-loader-symbol">
        <span />
        <BrandMark size={58} />
      </div>
      <strong>
        <TranslatedText text={"SellerOS"} />
      </strong>
      <p>
        <TranslatedText text={"Preparing your workspace"} />
      </p>
      <div className="startup-loader-track">
        <i />
      </div>
    </div>
  );
}
