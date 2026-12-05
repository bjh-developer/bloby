import { useState } from "react";
import { StoreProvider } from "./store";
import Home from "./ui/Home";
import Settings from "./ui/Settings";

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <StoreProvider>
      <Home
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAsk={() => {
          // Wired to AskSheet in Task 4
        }}
      />
      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
    </StoreProvider>
  );
}
