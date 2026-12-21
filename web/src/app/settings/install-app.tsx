"use client";

import { Download, Share } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const standaloneQuery = "(display-mode: standalone)";
const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia(standaloneQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
const isStandalone = () =>
  window.matchMedia(standaloneQuery).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * Put the app on the home screen. Chrome and Android offer a real install prompt;
 * on iPhone it's Safari's Share menu, so we explain where to tap.
 */
export function InstallApp() {
  const installed = useSyncExternalStore(subscribe, isStandalone, () => false);
  const ios = useSyncExternalStore(() => () => {}, isIos, () => false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setDone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || done) return <p className="text-sm text-muted-foreground">Installed. You&apos;re using the app from your home screen.</p>;

  if (prompt) {
    return (
      <Button
        type="button"
        className="gap-2"
        onClick={async () => {
          await prompt.prompt();
          const { outcome } = await prompt.userChoice;
          if (outcome === "accepted") setDone(true);
          setPrompt(null);
        }}
      >
        <Download className="size-4" aria-hidden="true" />
        Install the app
      </Button>
    );
  }

  if (ios) {
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          Open this page in Safari and tap Share <Share className="inline size-4 align-text-bottom" aria-label="(the square with an arrow)" />.
        </li>
        <li>Choose &ldquo;Add to Home Screen&rdquo;, then Add.</li>
      </ol>
    );
  }

  return (
    <p className="text-sm text-muted-foreground">
      On a phone, open this page in Chrome or Safari and choose &ldquo;Add to Home Screen&rdquo; or &ldquo;Install app&rdquo; from the browser menu.
    </p>
  );
}
