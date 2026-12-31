import axios from "axios";
import {useLayoutEffect, useRef, useState} from "react";
import {useLocation, useNavigate} from "react-router-dom";
import {setupPin, changePin} from "../api/client";
import {useAppMode} from "../components/AppModeContext";
import "./preferences.css";

export default function ParentSetupPage() {
  const navigate = useNavigate();
  const {state} = useLocation();
  const {hasPin, pinLength, refreshPinState, activateParentMode} = useAppMode();
  const [length, setLength] = useState<number>();
  const [old, setOld] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const size = length ?? pinLength;
  const active = useRef(true);
  useLayoutEffect(()=>{
    active.current = true;
    return ()=>{active.current = false;};
  },[]);
  function back() {
    if (state?.returnAfterPin || state?.fromSettings) navigate(-1);
    else navigate("/settings", {replace:true});
  }

  async function save() {
    if (busy || hasPin === null) return;
    if (next !== again) {
      setError("两次输入的 PIN 不一致，请重新确认。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (hasPin) {
        const result = await changePin(old, next);
        if (!result.success) {
          setOld("");
          setError(result.reason || "原 PIN 不正确，请重新输入。");
          return;
        }
      } else {
        await setupPin(next);
      }
      await refreshPinState();
      if (!active.current) return;
      activateParentMode(next);
      back();
    } catch (err) {
      setError(axios.isAxiosError(err) && typeof err.response?.data?.detail === "string"
        ? err.response.data.detail : "保存失败，请检查连接后重试。");
    } finally {
      setBusy(false);
    }
  }

  function field(label:string, value:string, update:(v:string)=>void, count:number) {
    return <label>{label}
      <input type="password" inputMode="numeric" autoComplete="off" required
        maxLength={count} minLength={count} value={value}
        onChange={event=>{update(event.target.value.replace(/\D/g,"")); setError("");}}/>
    </label>;
  }

  return <div className="ice-settings ice-pin">
    <h1>{hasPin === null ? "家长 PIN" : hasPin ? "修改家长 PIN" : "设置家长 PIN"}</h1>
    {hasPin === null ? <div role="status">正在确认 PIN 状态，连接异常时可
      <button onClick={()=>void refreshPinState()}>重新读取</button></div> :
      <form onSubmit={event=>{event.preventDefault(); void save();}}>
        <p>使用 4 至 6 位数字保护家长设置和敏感操作。</p>
        <fieldset disabled={busy}>
          {hasPin && field("原 PIN",old,setOld,pinLength)}
          <div role="group" aria-label="PIN 位数" className="ice-options">
            {[4,5,6].map(n=><button key={n} type="button" aria-pressed={size===n}
              onClick={()=>{if(size!==n){setLength(n);setNext("");setAgain("");setError("");}}}>{n} 位</button>)}
          </div>
          {field(hasPin?"新 PIN":"输入 PIN",next,setNext,size)}
          {field("确认 PIN",again,setAgain,size)}
          {error && <p role="alert">{error}</p>}
          <button className="ice-save" disabled={(hasPin && old.length!==pinLength) || next.length!==size || again.length!==size}>
            {busy?"正在保存…":"保存 PIN"}
          </button>
          <button type="button" onClick={back}>取消</button>
        </fieldset>
      </form>}
  </div>;
}
