import { createRoot } from "react-dom/client";
import { Providers } from "./providers";
import { App } from "./App";
import "./styles.css";
createRoot(document.getElementById("root")!).render(
  <Providers>
    <App />
  </Providers>,
);
