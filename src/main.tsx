import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/national-park/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-mono/wght.css";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/home.css";
import { App } from "./App";
import { StoreProvider } from "./core/store";

createRoot(document.getElementById("root")!).render(<StrictMode><StoreProvider><App /></StoreProvider></StrictMode>);
