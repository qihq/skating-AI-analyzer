import axios from "axios";
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { fetchHasPin, verifyPin } from "../api/client";
import { ChildView } from "../utils/childView";
import ParentUnlockModal from "./ParentUnlockModal";

type AppMode = "child" | "parent";

type AppModeContextValue = {
  mode: AppMode;
  isParentMode: boolean;
  childView: ChildView;
  hasPin: boolean | null;
  pinLength: number;
  parentPin: string | null;
  openParentDialog: () => void;
  setChildView: (nextView: ChildView) => void;
  switchToChildView: (nextView: ChildView) => void;
  switchToChildMode: () => void;
  enterParentMode: () => Promise<void>;
  activateParentMode: () => void;
  refreshPinState: () => Promise<void>;
};

const AppModeContext = createContext<AppModeContextValue | null>(null);
const MODE_STORAGE_KEY = "icebuddy.account-mode";
const CHILD_VIEW_STORAGE_KEY = "icebuddy.child-view";
const LOCK_SECONDS = 30;

export function useAppMode() {
  const value = useContext(AppModeContext);
  if (!value) {
    throw new Error("useAppMode must be used inside AppModeProvider");
  }
  return value;
}

function readInitialMode(): AppMode {
  return window.localStorage.getItem(MODE_STORAGE_KEY) === "parent" ? "parent" : "child";
}

function readInitialChildView(): ChildView {
  return window.localStorage.getItem(CHILD_VIEW_STORAGE_KEY) === "zhaozao" ? "zhaozao" : "tantan";
}

export function AppModeProvider({ children, sessionOnly = false }: { children: ReactNode; sessionOnly?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const verification = useRef(0);
  const openRequest = useRef(false);
  const [mode, setMode] = useState<AppMode>(() => sessionOnly ? 'child' : readInitialMode());
  const [childView, setChildViewState] = useState<ChildView>(readInitialChildView);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [pinLength, setPinLength] = useState(4);
  const [pin, setPin] = useState("");
  const [parentPin, setParentPin] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const lockSecondsLeft = lockedUntil ? Math.max(0, Math.ceil((lockedUntil - nowTick) / 1000)) : 0;
  const isLocked = lockSecondsLeft > 0;

  useEffect(() => {
    if (!lockedUntil) {
      return;
    }
    const timer = window.setInterval(() => setNowTick(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [lockedUntil]);

  useEffect(() => {
    if (lockedUntil && Date.now() >= lockedUntil) {
      setLockedUntil(null);
      setFailedAttempts(0);
      setError(null);
      setNowTick(Date.now());
    }
  }, [lockedUntil, nowTick]);

  const setModeAndPersist = (nextMode: AppMode) => {
    setMode(nextMode);
    if (!sessionOnly) window.localStorage.setItem(MODE_STORAGE_KEY, nextMode);
  };

  const setChildViewAndPersist = (nextView: ChildView) => {
    setChildViewState(nextView);
    window.localStorage.setItem(CHILD_VIEW_STORAGE_KEY, nextView);
  };

  const refreshPinState = async () => {
    try {
      const data = await fetchHasPin();
      setHasPin(data.has_pin);
      setPinLength(data.pin_length ?? 4);
    } catch {
      setHasPin(sessionOnly ? null : false);
      setPinLength(4);
    }
  };

  useEffect(() => {
    void refreshPinState();
  }, []);

  function closeDialog() {
    verification.current++;
    openRequest.current = false;
    setIsSubmitting(false);
    setDialogOpen(false);
    setPin("");
  }

  useEffect(() => {
    if (sessionOnly && !location.state?.pinDialog) closeDialog();
  }, [sessionOnly, location.key]);

  function dismiss() {
    closeDialog();
    if (sessionOnly && location.state?.pinDialog) navigate(-1);
  }

  const openParentDialog = () => {
    if (sessionOnly) {
      if (openRequest.current) return;
      openRequest.current = true;
      navigate(location.pathname + location.search, {state: {...location.state, pinDialog: true}});
    }
    setError(null);
    setPin("");
    setParentPin(null);
    setDialogOpen(true);
  };

  const enterParentMode = async () => {
    const request = verification.current;
    let nextHasPin = hasPin;
    if (nextHasPin === null) {
      try {
        const data = await fetchHasPin();
        nextHasPin = data.has_pin;
        setHasPin(data.has_pin);
        setPinLength(data.pin_length ?? 4);
      } catch {
        if (sessionOnly) {
          if (request === verification.current) {
            openParentDialog();
            setError("暂时无法读取家长设置。请检查家庭设备的连接。");
          }
          return;
        }
        nextHasPin = false;
        setHasPin(false);
        setPinLength(4);
      }
    }

    if (sessionOnly && request !== verification.current) return;
    if (nextHasPin === false) {
      navigate("/parent/setup");
      return;
    }

    openParentDialog();
  };

  const switchToChildMode = () => {
    setModeAndPersist("child");
    setParentPin(null);
    closeDialog();
    setError(null);
  };

  const switchToChildView = (nextView: ChildView) => {
    setChildViewAndPersist(nextView);
    switchToChildMode();
  };

  const handleSubmit = async () => {
    if (isLocked || isSubmitting) {
      return;
    }
    if (!new RegExp(`^\\d{${pinLength}}$`).test(pin)) {
      setError(`请输入 ${pinLength} 位数字 PIN。`);
      return;
    }

    const request = ++verification.current;
    setIsSubmitting(true);
    setError(null);
    try {
      const data = await verifyPin(pin);
      if (request !== verification.current) return;
      if (!data.valid) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        setPin("");
        if (nextAttempts >= 3) {
          setLockedUntil(Date.now() + LOCK_SECONDS * 1000);
          setError("PIN 已连续输错 3 次。");
        } else {
          setError("PIN 不正确，请再试一次。");
        }
        return;
      }

      setFailedAttempts(0);
      setLockedUntil(null);
      setModeAndPersist("parent");
      setParentPin(pin);
      dismiss();
    } catch (requestError) {
      if (request !== verification.current) return;
      if (axios.isAxiosError(requestError)) {
        setError(String(requestError.response?.data?.detail ?? "家长模式验证失败，请稍后重试。"));
      } else {
        setError("家长模式验证失败，请稍后重试。");
      }
    } finally {
      if (request === verification.current) setIsSubmitting(false);
    }
  };

  return (
    <AppModeContext.Provider
      value={{
        mode,
        isParentMode: mode === "parent",
        childView,
        hasPin,
        pinLength,
        parentPin,
        openParentDialog,
        setChildView: setChildViewAndPersist,
        switchToChildView,
        switchToChildMode,
        enterParentMode,
        activateParentMode: () => setModeAndPersist("parent"),
        refreshPinState,
      }}
    >
      {children}

      {dialogOpen ? (
        <ParentUnlockModal
          pin={pin}
          pinLength={pinLength}
          error={error}
          failedAttempts={failedAttempts}
          isSubmitting={isSubmitting}
          locked={isLocked}
          lockSecondsLeft={lockSecondsLeft}
          onChangePin={setPin}
          studio={sessionOnly}
          onClose={dismiss}
          onSubmit={() => void handleSubmit()}
        />
      ) : null}
    </AppModeContext.Provider>
  );
}
