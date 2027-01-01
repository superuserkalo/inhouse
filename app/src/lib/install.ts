import { Store } from "./store.ts";

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Set while the browser offers to install the page. */
export const installPrompt = new Store<InstallPrompt | null>(null);

export function watchInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt.set(event as InstallPrompt);
  });
  window.addEventListener("appinstalled", () => installPrompt.set(null));
}

export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  ("standalone" in navigator && navigator.standalone === true);

export function installSteps(): { where: string; steps: string[] } {
  const agent = navigator.userAgent;
  const safari = /Safari\//.test(agent) && !/Chrome|Chromium|Edg|OPR|Android/.test(agent);
  const phone = /iPhone|iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  if (phone) {
    return {
      where: "On iPhone and iPad",
      steps: ["Tap the Share button.", "Choose Add to Home Screen.", "Tap Add."],
    };
  }
  if (/Android/.test(agent)) {
    return {
      where: "On Android",
      steps: ["Open the browser menu.", "Choose Add to Home screen, then Install."],
    };
  }
  if (safari) {
    return {
      where: "In Safari on a Mac",
      steps: ["Open the File menu.", "Choose Add to Dock.", "Click Add."],
    };
  }
  if (/Firefox\//.test(agent)) {
    return {
      where: "In Firefox",
      steps: [
        "Firefox cannot install this as an app.",
        "Open this page in Chrome, Edge or Safari, or bookmark it.",
      ],
    };
  }
  return {
    where: "In Chrome or Edge",
    steps: [
      "Open the browser menu.",
      "In Chrome choose Cast, save and share. In Edge choose More tools, then Apps.",
      "Choose Install.",
    ],
  };
}
