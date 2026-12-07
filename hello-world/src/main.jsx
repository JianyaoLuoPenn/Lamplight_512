// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
