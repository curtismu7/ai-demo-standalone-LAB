import { useEffect, useState } from "react";
import { setMode, getInfo } from "../api";
import ShellBar from "../top-menu/ShellBar.jsx";
import { applyFontSize } from "../top-menu/TopMenu.jsx";
import HelpDialog from "../help-dialog/HelpDialog.jsx";
import { HELP_SECTIONS } from "../helpContent";
import TalkTrackDialog from "../talk-track/TalkTrackDialog.jsx";
import { ROUTES } from "../App.jsx";
const THEMES = ["auto", "light", "dark"];
const SIZES = ["S", "M", "L"];

// Owns mode/theme state and dialogs; the canonical kit renders the menu and its navigation.
export default function AppControls({ route, onReset, presenter = false, onTogglePresenter, talkTrack, onModeChange }) {
  const [theme, setTheme] = useState(() => {
    try { const t = document.documentElement.dataset.theme; return ["auto", "light", "dark"].includes(t) ? t : "auto"; } catch { return "auto"; }
  });
  const [fontStep, setFontStep] = useState(() => { try { const f = localStorage.getItem("aidemo.font"); return SIZES.includes(f) ? f : "M"; } catch { return "M"; } });
  const [helpOpen, setHelpOpen] = useState(false);
  const [modeMsg, setModeMsg] = useState("");
  const [realAvailable, setRealAvailable] = useState(false);
  const [mode, setModeState] = useState("mock");
  const [modeKnown, setModeKnown] = useState(false); // false until /api/info has answered, and for good if it fails

  // The app renders the Real-or-mock modal from this: null = not known yet, so the modal shows nothing rather than a wrong MOCK.
  // Share the current info snapshot, not just a badge string: the dashboard's API owner follows it.
  useEffect(() => { if (onModeChange) onModeChange(modeKnown ? { mode, realAvailable } : null); }, [mode, realAvailable, modeKnown]);
  useEffect(() => { getInfo().then((i) => { setRealAvailable(Boolean(i?.realAvailable)); setModeState(i?.mode || "mock"); setModeKnown(true); }).catch(() => {}); }, []);

  // "auto" removes data-theme so the OS preference (tokens.css / main.jsx mirror) shows through.
  useEffect(() => {
    if (theme === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("aidemo.theme", theme); } catch { /* not remembered */ }
  }, [theme]);
  useEffect(() => {
    applyFontSize(fontStep);
    try { localStorage.setItem("aidemo.font", fontStep); } catch { /* not remembered */ }
  }, [fontStep]);

  // Rule 19: clicking Real (or Mock) calls POST /api/mode. Real answers 409 while unconfigured;
  // when configured (AIDEMOLAB_REAL_*), Real activates the real PingOne exchange on the dashboard.
  const pickMode = async (source) => {
    const res = await setMode(source).catch(() => ({ ok: false, body: {} }));
    if (res.ok) setModeState(source);
    setModeMsg(res.ok
      ? (source === "real" ? "Switched to Real: the dashboard's Real PingOne exchange panel is active." : "Switched to Mock: everything is simulated again.")
      : res.body?.detail || "Real mode is not configured for this lab.");
  };

  return (
    <>
      <ShellBar
        brand={{ mark: "AI", name: "AI Demo", href: "#/dashboard" }}
        nav={{ items: ROUTES, current: route }}
        mode={{ value: mode === "real" ? "real" : "mock", onChange: pickMode, realAvailable, realHint: "Real mode is not configured for this lab" }}
        theme={{ value: theme, onChange: setTheme }}
        fontSize={{ value: fontStep, onChange: setFontStep }}
        present={onTogglePresenter ? { active: presenter, onToggle: onTogglePresenter, label: "Presenter" } : undefined}
        talkTrack={talkTrack}
        help={{ onClick: () => setHelpOpen(true), title: "What this lab is, and what is simulated" }}
        version={null}
        onReset={onReset}
        shelf
      />

      {modeMsg && <p className="mode-msg" role="status" data-testid="mode-msg">{modeMsg}</p>}
      <TalkTrackDialog isOpen={talkTrack?.active} onClose={talkTrack?.onToggle} talk={talkTrack?.talk ?? []} />
      <HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={HELP_SECTIONS} docsUrl="https://github.com/curtismu7/ai-demo-standalone-LAB#readme" />
    </>
  );
}
