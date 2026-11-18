import { createRoot } from "react-dom/client";
import { SoundProvider } from "./sound";
import { Providers } from "./providers";
import { App } from "./App";
import "./styles.css";
import "./flight.css";
createRoot(document.getElementById("root")!).render(
  <SoundProvider>
    <Providers>
      <App />
    </Providers>
  </SoundProvider>,
);
