import { useState } from "react";
import type { CalEvent, ParsedRequest } from "./types";
import { StoreProvider } from "./store";
import Home from "./ui/Home";
import Settings from "./ui/Settings";
import WeekSheet from "./ui/WeekSheet";
import AskSheet, { type InputSource } from "./ui/AskSheet";
import VerdictScreen from "./ui/Verdict";

interface ActiveAsk {
  parsed: ParsedRequest;
  askEvent: CalEvent;
  source: InputSource;
}

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [activeAsk, setActiveAsk] = useState<ActiveAsk | null>(null);

  return (
    <StoreProvider>
      {activeAsk ? (
        <VerdictScreen
          parsed={activeAsk.parsed}
          askEvent={activeAsk.askEvent}
          source={activeAsk.source}
          onBack={() => {
            window.scrollTo(0, 0);
            setActiveAsk(null);
          }}
          onAskAnother={() => {
            window.scrollTo(0, 0);
            setActiveAsk(null);
            window.requestAnimationFrame(() => {
              window.scrollTo(0, 0);
              setAskOpen(true);
            });
          }}
        />
      ) : (
        <Home
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAsk={() => setAskOpen(true)}
          onOpenWeek={() => setWeekOpen(true)}
        />
      )}

      {askOpen && (
        <AskSheet
          onClose={() => setAskOpen(false)}
          onResult={(parsed, askEvent, source) => {
            window.scrollTo(0, 0);
            setAskOpen(false);
            setActiveAsk({ parsed, askEvent, source });
          }}
        />
      )}

      {weekOpen && <WeekSheet onClose={() => setWeekOpen(false)} />}

      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
    </StoreProvider>
  );
}
