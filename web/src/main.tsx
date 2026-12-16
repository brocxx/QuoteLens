import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { warmUpBackend } from "./api/client";
import "./index.css";

warmUpBackend();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
