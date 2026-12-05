import { useState } from "react";
import { StoreProvider } from "./store";
import Home from "./ui/Home";
import Settings from "./ui/Settings";
import WeekSheet from "./ui/WeekSheet";

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);

  return (
    <StoreProvider>
      <Home
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenWeek={() => setWeekOpen(true)}
      />
      {weekOpen && <WeekSheet onClose={() => setWeekOpen(false)} />}
      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
    </StoreProvider>
  );
}
