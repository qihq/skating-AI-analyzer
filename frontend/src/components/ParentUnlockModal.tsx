import { useLayoutEffect, useRef } from "react";
import PinInput from "./PinInput";
import IslandDialog from "../modern/IslandDialog";
import SubmitButton from "../modern/SubmitButton";

type ParentUnlockModalProps = {
  studio?: boolean;
  pin: string;
  pinLength: number;
  error: string | null;
  failedAttempts: number;
  isSubmitting: boolean;
  locked: boolean;
  lockSecondsLeft: number;
  onChangePin: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export default function ParentUnlockModal({
  studio,
  pin,
  pinLength,
  error,
  failedAttempts,
  isSubmitting,
  locked,
  lockSecondsLeft,
  onChangePin,
  onClose,
  onSubmit,
}: ParentUnlockModalProps) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = modal.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [studio]);
  if (studio) return (
    <dialog className="view-sheet studio-pin" ref={modal} aria-labelledby="verify-title"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <form onSubmit={event => {event.preventDefault();onSubmit();}}>
        <h2 id="verify-title">输入家长 PIN</h2>
        <p>验证后可使用家长功能。发送给 AI 仍需单独确认。</p>
        <input type="password" inputMode="numeric" aria-label="家长 PIN" autoFocus autoComplete="off"
          value={pin} maxLength={pinLength} disabled={locked || isSubmitting}
          onChange={event => onChangePin(event.target.value.replace(/\D/g, ''))}/>
        {error && <p role="alert">{error}</p>}
        {locked && <p role="status">请在 {lockSecondsLeft} 秒后重试。</p>}
        <div><button type="button" onClick={onClose}>取消</button>
          <button className="primary" disabled={locked || isSubmitting || pin.length !== pinLength}>
            {isSubmitting ? '验证中…' : '验证家长 PIN'}
          </button></div>
      </form>
    </dialog>
  );
  return (
    <IslandDialog title="输入家长 PIN" description="验证后可上传训练视频、管理技能解锁与查看完整诊断细节。" icon="me" onClose={onClose} className="island-dialog__panel--compact" footer={<><button type="button" onClick={onClose} className="island-button island-button--secondary">取消</button><SubmitButton onClick={onSubmit} disabled={locked || pin.length !== pinLength} status={isSubmitting ? "submitting" : error ? "error" : "idle"} error={error} loadingLabel="验证中…" className="island-button island-button--primary">进入家长模式</SubmitButton></>}>
        <div className="island-pin-house"><div className="island-pin-house__roof" aria-hidden="true" /><p>请输入 {pinLength} 位数字</p>
          <PinInput
            length={pinLength}
            value={pin}
            onChange={onChangePin}
            autoFocus
            error={Boolean(error)}
            locked={locked}
            lockSecondsLeft={lockSecondsLeft}
            label="家长 PIN"
          />
        </div>
        {error ? <p className="island-dialog__error">{error}</p> : null}
        {failedAttempts > 0 && !error && !locked ? <p className="mt-4 text-center text-sm text-amber-500">已输错 {failedAttempts} 次。</p> : null}

    </IslandDialog>
  );
}
