import { useState } from "react";
import type { CalEvent, ParsedRequest } from "./types";
import { StoreProvider } from "./store";
import Home from "./ui/Home";
import Settings from "./ui/Settings";
import AskSheet from "./ui/AskSheet";
import VerdictScreen from "./ui/Verdict";

interface ActiveAsk {
  parsed: ParsedRequest;
  askEvent: CalEvent;
}

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [activeAsk, setActiveAsk] = useState<ActiveAsk | null>(null);

  return (
    <StoreProvider>
      {activeAsk ? (
        <VerdictScreen
          parsed={activeAsk.parsed}
          askEvent={activeAsk.askEvent}
          onBack={() => setActiveAsk(null)}
          onAskAnother={() => {
            setActiveAsk(null);
            setAskOpen(true);
          }}
        />
      ) : (
        <Home
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAsk={() => setAskOpen(true)}
        />
      )}

      {askOpen && (
        <AskSheet
          onClose={() => setAskOpen(false)}
          onResult={(parsed, askEvent) => {
            setAskOpen(false);
            setActiveAsk({ parsed, askEvent });
          }}
        />
      )}

      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
    </StoreProvider>
  );
}
