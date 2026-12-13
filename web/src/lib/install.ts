"use client";

import { useSyncExternalStore } from "react";

// Android Chrome offers "install" through an event that fires once, early. Keep it so the
// install card can use it whenever it is shown. iPhone has no such event: the card explains
// Safari's 공유 → 홈 화면에 추가 instead.
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const DISMISS = "laxmate.install-dismissed";
let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function listenForInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as PromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

function snapshot(): string {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(DISMISS) === "1";
  } catch {
    /* ignore */
  }
  if (standalone || dismissed) return "hidden";
  if (deferred) return "android";
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : "hidden";
}

export function useInstall() {
  const state = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    snapshot,
    () => "hidden",
  ) as "hidden" | "android" | "ios";
  return {
    state,
    install: async () => {
      if (!deferred) return;
      await deferred.prompt();
      deferred = null;
      notify();
    },
    dismiss: () => {
      try {
        localStorage.setItem(DISMISS, "1");
      } catch {
        /* ignore */
      }
      notify();
    },
  };
}
