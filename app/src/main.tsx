import { createRoot } from "react-dom/client";
import "./app.css";
import { App } from "./App.tsx";
import { watchInstallPrompt } from "./lib/install.ts";
import { startTheme } from "./lib/theme.ts";

startTheme();
watchInstallPrompt();
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
