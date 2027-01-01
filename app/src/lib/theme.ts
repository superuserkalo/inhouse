import { Store } from "./store.ts";

export type ThemeChoice = "system" | "light" | "dark";

const system = window.matchMedia("(prefers-color-scheme: dark)");
const saved = localStorage.getItem("theme");

export const themeChoice = new Store<ThemeChoice>(saved === "light" || saved === "dark" ? saved : "system");
export const dark = new Store(false);

function update() {
  const choice = themeChoice.get();
  dark.set(choice === "system" ? system.matches : choice === "dark");
  document.documentElement.dataset.theme = dark.get() ? "dark" : "light";
}

export function startTheme() {
  update();
  system.addEventListener("change", update);
}

export function chooseTheme(choice: ThemeChoice) {
  if (choice === "system") localStorage.removeItem("theme");
  else localStorage.setItem("theme", choice);
  themeChoice.set(choice);
  update();
}
