import {createPortal} from 'react-dom';
import {useEffect, useLayoutEffect, useRef, useState, type RefObject, type PointerEvent} from "react";
import {apiClient, type AnalysisDetail, type MediaManifest} from "../api/client";
import type {IceMediaPlayerHandle} from "../media/IceMediaPlayer";
import {describeRequestError, hasSourceTime} from "./selfuseCopy";
import {ClipCoach, figureSource} from "./ClipCoach";
import {CoachHistory} from "./CoachHistory";
import JumpStoryboard, {type JumpStage, type StoryFrame} from "../components/JumpStoryboard";

type Box = [number, number, number, number];
type Candidate = [...Box, number];
type Frame = {playback_time: number; seek_time: number | null; width: number; height: number; detection?: {status: string};
  source_pts: number; source_time_base: string; image_sha256: string; candidates: Candidate[]};
type Pose = {status: string; reason: string; landmarks: {id: number; x: number; y: number}[];
  connections: [number, number][]; omitted_outside_crop?: number[]};
type Side = "left" | "right";
type Row = {status: string; reason: string; box: Candidate | null; source: string | null; segment: string | null; pose: Pose | null;
  technical?: {binding: string; sides: Side[]; confirmed: Side | null}; identity_scope?: string};
type Revision = {choice: {index: number; candidate: number | null}; rows: Row[]; reanchor: boolean; parent: string | null;
  association_version: string; saved_review_range?: [number, number]; timeline?: Record<string, number | null>; combined_with?: string};
type Annotation = {stage: string; note: string};
type Clip = {key: string; window: [number, number]; frames: Frame[]; anchor: number; active_revision: string | null;
  revisions: Record<string, Revision>; annotations: Record<string, Annotation>; review_range?: [number, number];
  coach_crops?: Record<string, Record<string, Box>>;
  coach_image_frames?: Record<string, Record<string, number[]>>;
  review_representatives?: (number | null)[];
  local_comparison?: number[];
  tracking_status?: "running" | "interrupted"; progress?: string;
  jump_story_manual?: Record<string, Partial<Record<JumpStage, number>>>;
  motion_frames?: number[]; hip_path?: {index:number; segment:string; x:number; y:number}[];
  motion_marks?: {index:number; label:string; time:number; clip_time:number; stage?:JumpStage}[];
  jump_attempts?: {start:number; end:number; peak:number}[];
  jump_sequences?: Record<string, Record<string, {image?: string; coach_image?: string; size?: [number, number]; continuous_identity?: boolean;
    figures?: {index: number; point: [number, number]; target_status?: string}[]; indexes: number[]; manually_reviewed?: boolean; reason?: string}>>;
  review_rows: Record<string, Row[]>};
export type State = {active: string | null; clips: Record<string, Clip>; discovery_complete?: boolean;
  discover_status?: string; discovery_interrupted?: boolean};

const stages = {unmarked: "未标", preparation: "准备", takeoff: "起跳", airborne: "腾空", landing: "落冰", other: "其他／待确认"};
const statuses: Record<string,string> = {manual_anchor: "人工锚点（单帧选择）", associated: "自动跟随（相邻帧支持）", not_run: "未运行跟踪",
  manual_keyframe: "人工单帧 · 连续身份未验证",
  support_pending: "三帧身份支持尚未齐备", not_detected: "未检出人物", target_unconfirmed: "断点：目标待确认"};
const reasons: Record<string,string> = {candidate_evidence_missing: "候选身份特征不足",
  identity_ambiguous: "竞争目标不可区分", identity_or_continuity_conflict: "身份或连续位置不一致",
  after_identity_break: "未跨断点归属", competitive_boxes_intersect_crop: "附近有人重叠或交叉，暂不归属",
  temporal_tracks_disagree: "正放和倒放没有认到同一个人框",
  temporal_detection_discontinuity: "相邻原帧的人框接不上",
  reference_recheck_failed: "固定参考复核未通过",
  three_frame_support_pending: "相邻三帧未通过身份支持，不归属此帧",
  yolo_forward_failed: "本帧检测失败",
  no_valid_single_pose: "未取得单人骨架", visible_body_evidence_insufficient: "可见关节不足",
  landmarks_outside_bound_crop: "关键点越出原框"};
const emptyNote = {stage: "unmarked", note: ""};
const uncertainDistal = new Set([15,16,17,18,19,20,21,22,27,28,29,30,31,32]);

export type FilmTrack={
  scope:string|null;
  frames:{index:number;time:number;image:string;stage?:string}[];
  range?:[number,number];
  openRange?:()=>void;
  openPose?:()=>void;
};
export const phaseNames:Record<string,string>={prepare:'准备',takeoff:'起跳','pull-in':'收紧',apex:'最高点',rotation:'空中旋转',landing:'落冰',exit:'滑出'};

export function ClipReview({id, player, onMark, manifest, analysis, onFocus, onHistoryChange, onActionChange, actionDock, onTrack, onOriginal, onNotes, search = location.search}: {id: string; player: RefObject<IceMediaPlayerHandle | null>; onMark: () => void; manifest?: MediaManifest | null; analysis?: AnalysisDetail; search?: string;
  onTrack?:(track?:FilmTrack)=>void; onOriginal?:()=>void; onNotes?:(node:HTMLElement|null)=>void;
  actionDock?: HTMLDivElement | null;
  onFocus?: (receipt: string, index: number) => void; onHistoryChange?: () => void; onActionChange?: (scope: string | null) => void}) {
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const base = `/analysis/${encodeURIComponent(id)}/clip-review`;
  const query = new URLSearchParams(search);
  const clipLink = query.get('clip');
  const revisionLink = clipLink === null ? null : query.get('revision');
  const frameLink = clipLink === null ? null : query.get('frame');
  const firstUpload = query.has('discover') && clipLink === null;
  const [state, setState] = useState<State>();
  const discoveryStarted = useRef(false);
  const sequenceStarted = useRef("");
  const [disabled, setDisabled] = useState(false);
  const [requestBusy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [start, setStart] = useState("0");
  const [end, setEnd] = useState("");
  const [anchor, setAnchor] = useState("0");
  const [index, setIndex] = useState(0);
  const [revisionKey, setRevisionKey] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [checking, setChecking] = useState<{binding: string; side: Side}>();
  const [cropping, setCropping] = useState(false);
  const [reanchor, setReanchor] = useState(false);
  const [singleFrame, setSingleFrame] = useState(false);
  const [parent, setParent] = useState<string | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [drawing, setDrawing] = useState<[number, number] | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [mark, setMark] = useState(emptyNote);
  const [view, setView] = useState("pose");
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState<[number, number] | null>(null);
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [selectionOnly, setSelectionOnly] = useState(false);
  const [rangeEnd, setRangeEnd] = useState<number | null>(null);
  const [linkedTime, setLinkedTime] = useState<number | null>(null);
  const [sequenceDraft, setSequenceDraft] = useState<{scope: string; indexes: number[]; reviewed: boolean}>();
  const clip = state?.active ? state.clips[state.active] : undefined;
  const busy = requestBusy || state?.discover_status || (clip?.tracking_status === "running" ? "正在跟踪滑手…" : "");
  const revision = clip && revisionKey ? clip.revisions[revisionKey] : undefined;
  const historical = !!revision && revisionKey !== clip?.active_revision;
  const coachRange = historical ? revision.saved_review_range : clip?.review_range;
  const sequenceScope = `${clip?.key}/${revisionKey}/${coachRange?.join(":")}`;
  const actionScope = clip && revisionKey && coachRange && !historical ? sequenceScope : null;
  useLayoutEffect(()=>{if(state)onActionChange?.(requestBusy==='正在保存动作范围…'?null:actionScope);},[!!state,actionScope,onActionChange,requestBusy]);
  const draft = sequenceDraft?.scope === sequenceScope ? sequenceDraft : undefined;
  const hasJump = analysis?.action_type === "跳跃" || !!clip?.jump_attempts?.length;
  const savedSequence = clip && revisionKey && coachRange && clip.jump_sequences?.[revisionKey]?.[coachRange.join(":")];
  const frame = clip?.frames[index];
  const rows = revisionKey ? clip?.review_rows[revisionKey] : undefined;
  const rangePanel=useRef<HTMLDivElement>(null),sourcePanel=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(!onTrack)return;
    if(!clip||historical||requestBusy){onTrack(undefined);return}
    const marks=new Map<number,string>();
    for(const mark of clip.motion_marks??[])if(mark.stage)marks.set(mark.index,phaseNames[mark.stage]);
    for(const [stage,i] of Object.entries(clip.jump_story_manual?.[revisionKey??'']??{}))marks.set(i,phaseNames[stage]);
    const frames=clip.frames.flatMap(({seek_time:time},index)=>time!=null&&Number.isFinite(time)&&time>=0?
      [{time,index,image:'/api'+base+'/'+clip.key+'/image/'+index,stage:marks.get(index)}]:[]);
    const first=coachRange&&clip.frames[coachRange[0]]?.seek_time,last=coachRange&&clip.frames[coachRange[1]]?.seek_time;
    const pose=rows?.findIndex((r,i)=>!!r.pose?.connections.length&&!!coachRange&&i>=coachRange[0]&&i<=coachRange[1])??-1;
    onTrack({frames,scope:actionScope,range:first!=null&&last!=null&&last>first?[first,last]:undefined,
      openRange:!editing&&rangePanel.current?()=>rangePanel.current?.scrollIntoView({block:'center'}):undefined,
      openPose:pose>=0&&!editing?()=>{setPlaying(false);setIndex(pose);setView('pose');sourcePanel.current?.scrollIntoView({block:'center'})}:undefined});
    return()=>onTrack(undefined);
  },[clip,rows,actionScope,revisionKey,base,editing,historical,onTrack,requestBusy]);
  const row = rows?.[index];
  const reanchorRevision = row?.status === "not_run" ? revision?.parent ?? null : revisionKey;
  const reanchorStatus = reanchorRevision ? clip?.review_rows[reanchorRevision]?.[index]?.status : undefined;
  const manualStory: Partial<Record<JumpStage, StoryFrame>> = {};
  const automaticStory: Partial<Record<JumpStage, StoryFrame>> = {};
  if (clip && revisionKey) {
    const [first, last] = coachRange ?? [0, clip.frames.length - 1];
    for (const [stage, i] of Object.entries(clip.jump_story_manual?.[revisionKey] ?? {})) {
      if (i >= first && i <= last) manualStory[stage as JumpStage] = {
        frame: `F${i+1}`, image: `/api${base}/${clip.key}/image/${i}`, time: clip.frames[i].seek_time,
      };
    }
    for (const mark of historical ? [] : clip.motion_marks ?? []) {
      if (mark.stage) automaticStory[mark.stage] = {
        frame: `F${mark.index+1}`, image: `/api${base}/${clip.key}/image/${mark.index}`, time: mark.time, basis: mark.label,
      };
      const attempt = !historical && clip.jump_attempts?.find(a=>a.peak===mark.index && first<=a.start && a.end<=last);
      if (attempt) for (const [stage,i] of [["prepare",attempt.start],["exit",attempt.end]] as const) {
        automaticStory[stage] = {
          frame: `F${i+1}`, image: `/api${base}/${clip.key}/image/${i}`, time: clip.frames[i].seek_time,
          basis: stage==="prepare" ? "动作候选之前的原画" : "动作候选之后的原画",
        };
      }
    }
  }
  const checkedSide = checking?.binding === row?.technical?.binding ? checking?.side : undefined;
  const checkJoints = checkedSide === "left" ? [11,23] : checkedSide === "right" ? [12,24] : [];
  const crop = revisionKey && clip?.review_range ? clip.coach_crops?.[revisionKey]?.[clip.review_range.join(":")] : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void apiClient.get<State>(base, {signal:controller.signal}).then(({data}) => {
      if(controller.signal.aborted)return;
      const active = data.active ? data.clips[data.active] : undefined;
      const saved = data.clips[clipLink ?? ''];
      const savedRevision = revisionLink ?? saved?.active_revision;
      const rawIndex = frameLink ?? '';
      const savedIndex = /^\d+$/.test(rawIndex) ? Number(rawIndex) : -1;
      const savedFrame = saved?.frames[savedIndex];
      const linked = !!(saved && savedRevision && saved.revisions[savedRevision] && savedFrame?.seek_time != null);
      const loaded = linked ? saved : active?.active_revision ? active : Object.values(data.clips).reverse().find(c=>c.active_revision) ?? active;
      setState({...data, active:loaded?.key ?? null});
      if (linked) setLinkedTime(savedFrame.seek_time);
      else if (clipLink !== null) setError('找不到链接对应的已保存原帧。');
      if (loaded) {
        setRevisionKey(linked ? savedRevision : loaded.active_revision);
        setIndex(linked ? savedIndex : loaded.active_revision ? loaded.review_range?.[0] ?? loaded.anchor : loaded.anchor);
        setRangeStart(loaded.review_range?.[0] ?? null);
        setRangeEnd(loaded.review_range?.[1] ?? null);
        setEditing(Boolean(loaded && !loaded.active_revision && firstUpload && data.discovery_complete));
        setCropping(false);setPlaying(false);setLoop(null);
        setAnchor(loaded.frames[loaded.anchor].playback_time.toFixed(3));
        setStart(String(loaded.window[0]));
        setEnd(String(loaded.window[1]));
      }
    }).catch(e => {
      if (!controller.signal.aborted) {
        if ([403,404].includes(e.response?.status)) setDisabled(true);
        else setError(describeRequestError(e));
      }
    });
    return () => controller.abort();
  }, [base,clipLink,revisionLink,frameLink]);

  async function discover() {
    discoveryStarted.current = true;
    setError(""); setBusy("正在从原片找滑手和动作…");
    const showResult = (data: State) => {
      const found = data.active ? data.clips[data.active] : undefined;
      setState(data);
      if (!found) return;
      setRevisionKey(found.active_revision);
      setStart(String(found.window[0]));setEnd(String(found.window[1]));
      setAnchor(found.frames[found.anchor].playback_time.toFixed(3));
      setIndex(found.active_revision ? found.review_range?.[0] ?? found.anchor : found.anchor);
      setRangeStart(found.review_range?.[0] ?? null);setRangeEnd(found.review_range?.[1] ?? null);
      setEditing(!found.active_revision);setView(found.active_revision ? "pose" : "boxes");
    };
    try {
      const {data} = await apiClient.post<State>(`${base}/discover`, {}, {timeout:1195000});
      showResult(data);
    } catch (e) {
      const current = await apiClient.get<State>(base, {timeout:8000}).then(r => r.data).catch(() => undefined);
      if (current?.discovery_complete) showResult(current);
      else if (current?.discover_status) setState(current);
      else setError(describeRequestError(e));
    }
    finally {setBusy("");}
  }

  useEffect(() => {
    if (firstUpload && state && !state.discovery_complete && !state.active && !state.discover_status && !state.discovery_interrupted &&
        !discoveryStarted.current) void discover();
  }, [firstUpload,state]);

  useEffect(() => {
    if (!state?.discover_status && requestBusy !== "正在从原片找滑手和动作…") return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      void apiClient.get<State>(base, {signal:controller.signal,timeout:8000}).then(({data}) => {
        if (data.discovery_complete && !data.discover_status) {
          setError("");
          const saved = data.active ? data.clips[data.active] : undefined;
          if (saved) {
            setRevisionKey(saved.active_revision);
            setIndex(saved.active_revision ? saved.review_range?.[0] ?? saved.anchor : saved.anchor);
            setRangeStart(saved.review_range?.[0] ?? null);
            setRangeEnd(saved.review_range?.[1] ?? null);
            setEditing(!saved.active_revision);setView(saved.active_revision ? "pose" : "boxes");
            setStart(String(saved.window[0]));setEnd(String(saved.window[1]));
            setAnchor(saved.frames[saved.anchor].playback_time.toFixed(3));
          }
          setState(data);
        } else {
          const provisional = data.active ? data.clips[data.active] : undefined;
          if (provisional && !clip && provisional.frames.length) {
            setIndex(provisional.anchor);
            setStart(String(provisional.window[0]));
            setEnd(String(provisional.window[1]));
            setAnchor(provisional.frames[provisional.anchor].playback_time.toFixed(3));
          }
          setState(current=>current && (provisional && !current.active ? data : {...current,
            discover_status:data.discover_status,discovery_interrupted:data.discovery_interrupted}));
        }
      }).catch(()=>{});
    }, 3000);
    return ()=>{window.clearInterval(timer);controller.abort();};
  }, [base,Boolean(state?.discover_status),requestBusy,Boolean(clip)]);

  useEffect(() => {
    if (!firstUpload || !state?.discovery_complete || !clip || !revisionKey || !coachRange || historical ||
        requestBusy || !clip.jump_attempts?.length || !clip.motion_frames || clip.motion_frames.length < 3 ||
        sequenceStarted.current === sequenceScope || clip.jump_sequences?.[revisionKey]?.[coachRange.join(":")]) return;
    sequenceStarted.current = sequenceScope;
    void saveAutomaticSequence();
  }, [firstUpload,state?.discovery_complete,sequenceScope,requestBusy]);

  async function saveAutomaticSequence() {
    if (!clip || !revisionKey || !coachRange || !clip.motion_frames) return;
    setError("");setPlaying(false);setBusy("正在对齐冰场和分离滑手…");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/jump-sequence`, {
        revision:revisionKey,range:coachRange,indexes:clip.motion_frames,automatic:true}, {timeout:120000});
      setState({...data,active:clip.key});
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  useEffect(() => {
    if (linkedTime === null) return;
    const handle = player.current;
    const video = handle?.video();
    if (!handle || !video) return;
    function follow() {
      if (!video!.videoWidth) return;
      if (!hasSourceTime(video!,manifest)) {setError('当前播放源未验证原帧时间映射。');return;}
      handle!.pause();handle!.seek(Math.ceil(linkedTime! * 1e6)/1e6);
      video!.scrollIntoView?.({block:'center'});setLinkedTime(null);setError('');
    }
    video.addEventListener('loadedmetadata',follow);
    follow();
    return ()=>video.removeEventListener('loadedmetadata',follow);
  }, [linkedTime,manifest,player]);

  useEffect(() => {
    if (!clip || (clip.tracking_status !== "running" && !/跟踪|分析采样帧/.test(requestBusy))) return;
    const key = clip.key;
    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      try {
        const {data} = await apiClient.get<State>(base, {signal:controller.signal, timeout:10000});
        if (controller.signal.aborted) return;
        const updated = data.clips[key];
        if (updated?.progress !== clip.progress) setState({...data, active:key});
        if (updated?.tracking_status !== "running") {
          setState({...data, active:key});
          setRevisionKey(updated.active_revision);
          return;
        }
      } catch {
        // A reconnect only reads status; it never resubmits tracking.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 2500);
    };
    timer = window.setTimeout(poll, 2500);
    return () => {controller.abort();window.clearTimeout(timer);};
  }, [base, clip, requestBusy]);

  useEffect(() => {setMark(clip?.annotations[String(index)] ?? emptyNote);}, [clip, index]);
  useEffect(() => {setNotice("");}, [index]);
  useEffect(() => {
    if (!playing || !clip) return;
    if (!loop && index >= clip.frames.length-1) {setPlaying(false); return;}
    const wrapping = loop && index === loop[1];
    const next = wrapping ? loop[0] : index+1;
    const ms = wrapping ? 125 : (clip.frames[next].playback_time-clip.frames[index].playback_time)*1000;
    const timer = window.setTimeout(() => setIndex(next), Math.max(25, ms));
    return () => window.clearTimeout(timer);
  }, [playing, loop, clip, index]);

  async function prepare(time: number, mode: "sample" | "detect" | "saved" | "reanchor") {
    setBusy("正在准备原帧和人物框…"); setError(""); setPlaying(false);
    setSelectionOnly(false);
    try {
      // Keep the original request when re-anchoring an already detected result.
      setSingleFrame(false);
      if (mode === "reanchor") {
        setReanchor(true); setParent(reanchorRevision); setEditing(true); setChoice(null); setBox(null); setView("boxes");
      } else {
        const sameWindow = clip && Number(start) === clip.window[0] && end !== "" && Number(end) === clip.window[1];
        const {data} = await apiClient.post<State & {preview_index: number}>(`${base}/detect`, {start:Number(start),
          end:end === "" ? null : Number(end), anchor:time, clip:mode === "saved" || sameWindow ? clip?.key : undefined,
          sample_only:mode === "sample"}, {timeout:595000});
        const found = data.clips[data.active!];
        if (mode !== "sample" && !found.active_revision && found.frames[data.preview_index].candidates.length === 1) {
          const selected = found.frames[data.preview_index];
          setBusy("已找到滑手，正在跟踪和提取骨架…");
          const {data:target} = await apiClient.post<State>(`${base}/analyze`, {
            clip:found.key,index:data.preview_index,candidate:0,frame_sha:selected.image_sha256,auto_pick:true,selection_only:true,
          }, {timeout:120000});
          const choice = target.clips[found.key].active_revision;
          setState(target);setRevisionKey(choice);setIndex(data.preview_index);setRangeStart(found.review_range?.[0] ?? null);setRangeEnd(found.review_range?.[1] ?? null);
          setEditing(false);setBox(null);setChoice(null);setView("pose");
          const {data:tracked} = await apiClient.post<State>(`${base}/${found.key}/track-selection`, {revision:choice}, {timeout:1195000});
          setState(tracked);setRevisionKey(tracked.clips[found.key].active_revision);
          return;
        }
        setState(data); setRevisionKey(found.active_revision); setIndex(data.preview_index);
        setRangeStart(found.review_range?.[0] ?? null);setRangeEnd(found.review_range?.[1] ?? null);
        setReanchor(false); setParent(null); setEditing(mode !== "sample"); setChoice(null); setBox(null);
        setView(mode === "sample" ? "original" : "boxes");
      }
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  async function analyze(continueRevision?: string) {
    if (!clip || !frame) return;
    setError(""); setBusy(continueRevision ? "正在跟踪滑手…" : selectionOnly ? "正在保存选人…" : "正在分析采样帧，请保留此页…");
    try {
      const {data} = await apiClient.post<State>(continueRevision ? `${base}/${clip.key}/track-selection` : `${base}/analyze`,
        continueRevision ? {revision:continueRevision} : {clip:clip.key, index, revision:parent,
          candidate:choice, box, frame_sha:frame.image_sha256, reanchor, selection_only:selectionOnly}, {timeout:1195000});
      setState(data); setRevisionKey(data.clips[clip.key].active_revision);
      const found = data.clips[clip.key];
      setRangeStart(found.review_range?.[0] ?? null);setRangeEnd(found.review_range?.[1] ?? null);
      if (found.jump_attempts?.length) setIndex(found.review_range?.[0] ?? found.anchor);
      setEditing(false);setSelectionOnly(false);setView("pose");
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  async function saveSinglePose() {
    if (!clip || !frame || choice === null) return;
    setError(""); setBusy("正在计算这一帧的骨架…");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/manual-keyframe/${index}`, {
        revision:revisionKey, frame_sha:frame.image_sha256, candidate:choice}, {timeout:120000});
      setState({...data, active:clip.key}); setEditing(false); setSingleFrame(false); setView("pose");
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  async function saveMark() {
    if (!clip) return;
    setError(""); setBusy("正在保存关键帧…");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/annotation/${index}`, mark);
      setState({...data, active:clip.key}); onMark(); setNotice("已保存该采样帧阶段和备注");
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  async function saveJumpStage(stage: JumpStage, selected: number | null) {
    if (!clip || !revisionKey) return;
    setBusy("正在保存跳跃分解…"); setPlaying(false); setError("");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/jump-story/${stage}`, {revision: revisionKey, index: selected});
      setState({...data, active:clip.key});
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  async function saveCoachCrop() {
    if (!clip?.review_range || !revisionKey || !box) return;
    setError("");setBusy("正在保存送审圈定…");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/coach/crop`, {
        revision:revisionKey, range:clip.review_range, crop:box.map((v,i)=>i<2 ? Math.ceil(v/2)*2 : Math.floor(v/2)*2),
      });
      setState({...data, active:clip.key});setCropping(false);setEditing(false);setView("pose");
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  async function saveReviewRange(first = rangeStart, last = rangeEnd) {
    if (!clip || first === null || last === null || first >= last) return;
    setError("");setPlaying(false);setBusy("正在保存动作范围…");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/review-range`, {start:first, end:last});
      setRangeStart(first);setRangeEnd(last);
      setState({...data, active:clip.key});setNotice("已保存动作范围"); return true;
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  async function prepareRepresentatives(clipKey: string, revision: string, range: [number, number]) {
    setError("");setPlaying(false);setBusy("正在准备动作代表帧…");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clipKey}/representative-frames`, {revision, range}, {timeout:120000});
      setState({...data, active:clipKey});setView("pose");
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy("");}
  }

  if (disabled) return null;
  const displayPose = view === "pose" && !editing ? row?.pose : null;
  const joints = new Map(displayPose?.landmarks.map(p => [p.id,p]));
  const currentBox = editing && !cropping ? box ?? (choice == null ? null : frame?.candidates[choice]) : row?.box;
  const control = "app-pill";
  const showBoxes = view !== "original";
  const coverage = (items: Row[]) => {
    const followed = items.filter(r=>r.status==="associated" && r.box && r.segment && r.identity_scope!=="representative_same_frame");
    const withPose = (r: Row) => !!r.pose?.connections.length && r.pose.status !== "attribution_unresolved";
    const count = (status: string) => items.filter(r=>r.status===status).length;
    const bones = followed.filter(withPose).length;
    return `${items.length} 帧 · 自动跟随 ${followed.length}（有骨架 ${bones}，只有框 ${followed.length-bones}） · 全部有骨架 ${items.filter(withPose).length} · 人工锚点 ${count("manual_anchor")} · 人工单帧 ${count("manual_keyframe")} · 未运行 ${count("not_run")} · 失锁或未检出 ${count("target_unconfirmed")+count("not_detected")} · 待确认 ${count("support_pending")}`;
  };
  function draw(e: PointerEvent<SVGSVGElement>, point: [number, number]) {
    if (!frame) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(Math.max(0, Math.min(frame.width,(e.clientX-rect.left)*frame.width/rect.width)));
    const y = Math.round(Math.max(0, Math.min(frame.height,(e.clientY-rect.top)*frame.height/rect.height)));
    setBox([Math.min(point[0],x),Math.min(point[1],y),Math.max(point[0],x),Math.max(point[1],y)]);
  }
  const jump = (time = frame?.seek_time) => {
    const video = player.current?.video();
    if (!video?.videoWidth || !video.videoHeight || video.error) {setError("播放器尚无可见画面；请使用已保存的原帧。"); return;}
    if (!hasSourceTime(video, manifest)) {setError("当前播放源未验证原帧时间映射。"); return;}
    if (time != null) {player.current?.pause(); player.current?.seek(Math.ceil(time*1e6)/1e6); onOriginal?.(); setError("");}
  };
  const mergeable = revision?.timeline && !revision.combined_with && clip &&
    Object.entries(clip.revisions).filter(([other,r])=>other!==revisionKey && !!r.timeline &&
      !r.combined_with && r.association_version===revision.association_version)
      .map(([id,r])=>({id, score:r.rows.filter(row=>row.box!=null).length,
        common:Object.entries(revision.timeline!).filter(([p,v])=>v!=null && r.timeline![p]!=null).map(([p,v])=>[p,v,r.timeline![p]])}))
      .filter(r=>r.common.length>=8 && r.common.every(([,a,b])=>a===b))
      .sort((a,b)=>b.score-a.score)[0]?.id;
  async function refreshAnalysis(wholeWindow: boolean, combineWith?: string) {
    if (!clip || !revision || !revisionKey) return;
    setPlaying(false);setBusy(combineWith ? "正在核对两次选人的共同画面…" : "正在用新版分析。上一版会保留。");setError("");
    const i=revision.choice.index;
    try{
      const {data}=await apiClient.post<State>(`${base}/analyze`,{clip:clip.key,index:i,revision:revisionKey,
        frame_sha:clip.frames[i].image_sha256,refresh_revision:!combineWith,whole_window:wholeWindow,
        combine_with:combineWith},{timeout:1195000});
      const updated=data.clips[clip.key];
      setState(data);setRevisionKey(updated.active_revision);setView("pose");
      setRangeStart(updated.review_range?.[0] ?? null);setRangeEnd(updated.review_range?.[1] ?? null);
      onHistoryChange?.();
    }catch(e){setError(describeRequestError(e));}finally{setBusy("");}
  }

  return <section aria-labelledby="clip-review-heading" className="app-card clip-review-tools" style={{display:"grid", gap:12}}>
    {actionDock && (busy || error) && createPortal(<>
      {busy && <span role="status">{busy}</span>}
      {error && <span role="alert">{error}</span>}
    </>,actionDock)}
    <h2 id="clip-review-heading">{editing && !cropping ? "请点一下孩子" : "动作与画面"}</h2>
    {editing && !cropping && <p>选中后会出现黄色框。确认后，系统会检查前后画面。</p>}
    {(firstUpload || actionDock) && (!clip || state?.discovery_interrupted) && !state?.discover_status &&
      <button type="button" className={control} disabled={!state || !!busy} onClick={()=>void discover()}>
        {state?.discovery_interrupted ? "继续查找动作" : "自动找动作"}</button>}
    {firstUpload && state?.discovery_complete && !busy && !clip?.jump_attempts?.length &&
      <p role="status">{editing ? "画面里有多位滑手，请点选你要看的那一位。" :
        clip?.active_revision ? "暂未找到可靠的跳跃。可回看已经跟住的滑行片段，或请 AI 只评价这段能看清的动作。" :
          "暂未找到能可靠定位的跳跃，可用原片或手动选段继续复看。"}</p>}
    <details><summary>手动选段与改选人</summary>
    <div style={{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}}>
      <label>起点（秒） <input className="app-input" style={{width:84}} type="number" min="0" step="any" value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>终点（秒） <input className="app-input" style={{width:84}} type="number" min="0" step="any" placeholder="片尾" value={end} onChange={e=>setEnd(e.target.value)}/></label>
      <label>选人时刻（秒） <input className="app-input" style={{width:84}} type="number" min="0" step="any" value={anchor} onChange={e=>setAnchor(e.target.value)}/></label>
      <button type="button" className={control} disabled={!!busy} onClick={() => {
        const video = player.current?.video();
        if (!video?.videoWidth || !video.videoHeight || video.readyState < 2 || video.seeking || video.error) {setError("播放器没有可选的可见画面。"); return;}
        if (!hasSourceTime(video, manifest)) {setError("当前播放源未验证原帧时间映射。"); return;}
        setAnchor(video.currentTime.toFixed(3)); setError("");
      }}>用播放位置选人</button>
      <button type="button" className={control} disabled={!state || !!busy || cropping} onClick={()=>void prepare(Number(start), "sample")}>准备原帧</button>
      <button type="button" className={control} disabled={!state || !!busy || cropping} onClick={()=>void prepare(Number(anchor), "detect")}>AI 检测滑手</button>
    </div>
    {!editing && !historical && revision && !revision.reanchor && clip && <div className="track-gaps">
      <button type="button" className={control} disabled={!!busy} onClick={()=>void refreshAnalysis(false)}>用新版重新分析</button>
      {clip.review_range && (clip.review_range[0]!==0 || clip.review_range[1]!==clip.frames.length-1) &&
        <button type="button" className={control} disabled={!!busy} onClick={()=>void refreshAnalysis(true)}>重新分析整段原片</button>}
      {mergeable && <button type="button" className={control} disabled={!!busy}
        onClick={()=>void refreshAnalysis(false,mergeable)}>合看两次选人</button>}
    </div>}
    </details>
    {(busy || state?.discover_status) && <p role="status" style={{margin:0}}>{state?.discover_status ?? clip?.progress ?? busy}</p>}
    {!busy && clip?.tracking_status === "interrupted" && <p role="status">上次跟踪中断。选人已保存，可点「跟踪并分析这段」继续。</p>}
    {error && <p role="alert" style={{margin:0}}>{error}</p>}
    {!!state && Object.keys(state.clips).length > 0 && <CoachHistory base={base} search={search} refresh={historyRefresh} onFocus={onFocus} onEvidence={(entry, i, time)=>{
      const saved = state.clips[entry.clip];
      if (!saved?.revisions[entry.revision]) return;
      if (entry.clip !== clip?.key) {
        setState({...state,active:entry.clip});setStart(String(saved.window[0]));setEnd(String(saved.window[1]));
        setAnchor(saved.frames[saved.anchor].playback_time.toFixed(3));
        setRangeStart(saved.review_range?.[0] ?? null);setRangeEnd(saved.review_range?.[1] ?? null);
      }
      setRevisionKey(entry.revision);setIndex(i ?? saved.anchor);setEditing(false);setCropping(false);
      setPlaying(false);setLoop(null);setLinkedTime(time);
    }}/>}
    {!hasJump && !draft && !savedSequence && revisionKey && coachRange && !historical && !editing &&
      revision?.association_version !== "coach-target-only-v1" && <button type="button" className={control} disabled={!!busy}
        onClick={()=>setSequenceDraft({scope:sequenceScope,indexes:[],reviewed:false})}>动作分解</button>}
    {(hasJump || draft || savedSequence) && clip && revisionKey && coachRange && (()=>{
      const sequence = savedSequence || undefined;
      const ids = sequence?.indexes ?? clip.coach_image_frames?.[revisionKey]?.[coachRange.join(":")] ?? (!historical ? clip.motion_frames : undefined);
      const proposed = !historical && (clip.motion_frames?.length ?? 0) >= 3 ? clip.motion_frames : undefined;
      const hips = !historical ? clip.hip_path ?? [] : [];
      const closeFrames = new Set<number>(ids);
      if (!historical && clip.motion_marks?.length) {
        const peak = clip.motion_marks[0].index;
        for (const i of [coachRange[0], peak-1, peak, peak+1, coachRange[1]]) {
          if (i >= coachRange[0] && i <= coachRange[1] && rows?.[i]?.box && clip.frames[i].seek_time !== null) closeFrames.add(i);
        }
      }
      const seek = (i: number) => {setIndex(i);setView("original");setPlaying(false);setLoop(null);setLinkedTime(clip.frames[i].seek_time);};
      const attempts = !historical && !editing && !!clip.jump_attempts?.length ? <div aria-label="自动发现的动作区间"
          style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          {clip.jump_attempts.map(({start:first,end:last,peak},n)=><button type="button" className={control}
            key={peak} disabled={!!busy} aria-pressed={coachRange[0]===first && coachRange[1]===last} onClick={async()=>{
              if ((coachRange[0]!==first || coachRange[1]!==last) && !await saveReviewRange(first,last)) return;
              seek(peak);
            }}>动作候选 {n+1}{clip.frames[first].seek_time!=null&&clip.frames[last].seek_time!=null&&<small> · {clip.frames[first].seek_time?.toFixed(3)}–{clip.frames[last].seek_time?.toFixed(3)} 秒</small>}</button>)}
        </div> : null;
      return <section aria-label={sequence?.image ? "同一冰场跳跃分解图" : "跳跃逐帧对照"} style={{display:"grid",gap:8}}>
        <h3 style={{margin:0}}>{sequence?.image ? "同一冰场跳跃分解图" : "跳跃逐帧对照"}</h3>
        {actionDock ? createPortal(attempts,actionDock) : attempts}
        {sequence?.image && sequence.figures && sequence.size ? <>
          <p style={{margin:0}}>多个身影是同一人的不同时刻。{sequence.manually_reviewed && "部分原帧由人工核对，自动跟踪缺口仍保留。"}</p>
          <figure style={{position:"relative",margin:"36px 0 0",maxWidth:960,containerType:"inline-size"}}>
            <img src={`/api${base}/${clip.key}/jump-sequence/${sequence.image}`} alt="同一冰场背景上，同一滑手的多个实际身影"
              style={{display:"block",width:"100%",aspectRatio:sequence.size.join("/")}}/>
            {sequence.figures.map(({index:i,point},n)=><button type="button" key={i}
              style={{position:"absolute",left:`clamp(18px, ${100*point[0]/sequence.size![0]}%, 100% - 18px)`,top:`${100*point[1]/sequence.size![1]}%`,
                transform:"translate(-50%,-50%)",width:44,height:44,padding:0,background:"transparent",border:0}}
              aria-label={`身影 ${n+1} · F${i+1} · ${clip.frames[i].seek_time?.toFixed(3)} 秒`} aria-pressed={index===i}
              onClick={()=>seek(i)}>
              <span style={{position:"absolute",top:`calc(50% - ${100*point[1]/sequence.size![0]}cqw - 32px)`,
                width:26,lineHeight:"26px",borderRadius:6,background:index===i?"var(--action, #184f3d)":"var(--tint, #e6eee5)",
                color:index===i?"var(--on, white)":"var(--ink, #182721)"}}>{n+1}</span>
            </button>)}
          </figure>
          <div aria-label="分解图时间轴" style={{display:"flex",gap:6,flexWrap:"wrap"}}>{sequence.figures.map(({index:i,target_status},n)=><button
            type="button" className={control} key={i} aria-pressed={index===i} onClick={()=>seek(i)}>
            {n+1} · F{i+1} · {clip.frames[i].seek_time?.toFixed(3)} 秒 · {figureSource[target_status ?? "unconfirmed"]}</button>)}</div>
        </> : <p style={{margin:0}}>{sequence?.reason ?? "未取得可核对的同背景合成图。"} {sequence?.manually_reviewed && "原帧经人工核对。"} 图中时刻不代表起跳或触冰的精确时刻。</p>}
        {!historical && !!clip.motion_marks?.length && <div style={{display:'flex',flexWrap:'wrap',gap:6}}>{clip.motion_marks.map(m=><button key={m.index} className={control} aria-pressed={index===m.index} onClick={()=>seek(m.index)}>F{m.index+1} · 原片 {m.time.toFixed(3)} 秒（片内 {m.clip_time.toFixed(3)} 秒）· {m.label}</button>)}</div>}
        {hips.length > 1 && <details><summary>髋中点投影 · 未消除镜头移动</summary>
          <svg viewBox={`0 0 ${clip.frames[0].width} ${clip.frames[0].height}`} style={{width:'100%',maxWidth:600}}>
            <image href={`/api${base}/${clip.key}/image/${index}`} width="100%" height="100%"/>
            {hips.map((p,n)=>{const prev=hips[n-1];return <g key={p.index}>
              {prev && prev.segment===p.segment && prev.index+1===p.index && <line x1={prev.x} y1={prev.y} x2={p.x} y2={p.y} stroke="#047188" strokeWidth={5}/>}
              <circle cx={p.x} cy={p.y} r={index===p.index ? 15 : 8} fill="#ffbc40" stroke="#26313d" strokeWidth={3}/></g>})}
          </svg></details>}
        {closeFrames.size > 0 && <details open={!sequence?.image}>
          <summary>查看动作前后原画</summary>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,160px),1fr))",gap:8,maxWidth:960}}>
          {[...closeFrames].sort((a,b)=>a-b).map(i=><button key={i} type="button" className={control} style={{display:"grid",gap:4,minWidth:0,padding:4,textAlign:"left"}}
            onClick={()=>seek(i)}>
            <img src={`/api${base}/${clip.key}/image/${i}`} alt="" loading="lazy" style={{display:"block",width:"100%",height:"auto",aspectRatio:`${clip.frames[i].width}/${clip.frames[i].height}`}}/>
            <span>F{i+1} · {clip.frames[i].seek_time?.toFixed(3)} 秒</span>
          </button>)}
          </div>
        </details>}
        {!historical && !editing && proposed && !sequence?.continuous_identity && <button type="button" className={control} disabled={!!busy}
          onClick={()=>void saveAutomaticSequence()}>用推荐原帧生成分解图</button>}
        {!historical && !editing && <details open={!!draft && !savedSequence}>
          <summary>选择分解图原帧</summary>
          <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBlock:8}}>
            {clip.frames.map((frame,i)=>i >= coachRange[0] && i <= coachRange[1] && frame.seek_time !== null &&
              (rows?.[i]?.box || frame.candidates.length === 1) && <button key={i} type="button" className={control}
                aria-pressed={draft?.indexes.includes(i) ?? false} onClick={()=>{
                  const indexes = draft?.indexes ?? [];
                  if (indexes.length === 6 && !indexes.includes(i)) return;
                  setSequenceDraft({scope:sequenceScope,indexes:indexes.includes(i) ? indexes.filter(j=>j!==i) : [...indexes,i],reviewed:false});
                  seek(i);
                }}>F{i+1} · {frame.seek_time.toFixed(3)} 秒</button>)}
          </div>
          <label style={{display:"block"}}><input type="checkbox" checked={draft?.reviewed ?? false}
            onChange={e=>setSequenceDraft({scope:sequenceScope,indexes:draft?.indexes ?? [],reviewed:e.target.checked})}/>
            我已看过连续原片，所选画面是同一人、同一次跳跃。</label>
          <button type="button" className={control} disabled={!!busy || !draft || draft.indexes.length<3 || !hasJump && !draft.reviewed} onClick={async()=>{
            if (!draft) return;
            setError("");setPlaying(false);setBusy("正在对齐冰场和分离滑手…");
            try {
              const {data} = await apiClient.put<State>(`${base}/${clip.key}/jump-sequence`, {
                revision:revisionKey,range:coachRange,indexes:draft.indexes,same_jump_reviewed:draft.reviewed}, {timeout:120000});
              setState({...data,active:clip.key});
            } catch (e) {setError(describeRequestError(e));}
            finally {setBusy("");}
          }}>生成分解图（{draft?.indexes.length ?? 0}/6）</button>
        </details>}
      </section>;
    })()}
    {(analysis?.action_type === "跳跃" || !!clip?.jump_attempts?.length) && <JumpStoryboard automatic={automaticStory} manual={manualStory}
      currentIndex={coachRange && index >= coachRange[0] && index <= coachRange[1] && row?.box &&
        ["manual_anchor", "associated", "manual_keyframe"].includes(row.status) ? index : undefined}
      onChange={revision && !historical && !editing && analysis?.action_type === "跳跃" ? saveJumpStage : undefined}
      disabled={!!busy} onSeek={time=>{setPlaying(false);setLinkedTime(time);}} />}
    {clip && frame && <>
      <div style={{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}}>
        <label>片段 <select className="app-select" value={clip.key} disabled={!!busy || cropping} onChange={e=>{
          const next = state!.clips[e.target.value];
          setState({...state!,active:next.key}); setRevisionKey(next.active_revision);
          setIndex(next.active_revision ? next.review_range?.[0] ?? next.anchor : next.anchor);
          setRangeStart(next.review_range?.[0] ?? null);setRangeEnd(next.review_range?.[1] ?? null);
          setStart(String(next.window[0]));setEnd(String(next.window[1]));setAnchor(next.frames[next.anchor].playback_time.toFixed(3));
          setEditing(false); setSingleFrame(false); setChoice(null); setBox(null); setPlaying(false);setLoop(null);
          setReanchor(false);setParent(null);setView(next.active_revision ? "pose" : "boxes");
        }}>{Object.values(state!.clips).map((c,i)=><option key={c.key} value={c.key}>#{i+1} · {c.active_revision ? "已复盘" : "待选人"} · {c.window[0].toFixed(2)}–{c.window[1].toFixed(2)} 秒</option>)}</select></label>
        {revision && <label>保存修订 <select className="app-select" value={revisionKey ?? ""} disabled={!!busy || cropping} onChange={e=>{
          setRevisionKey(e.target.value); setEditing(false); setPlaying(false);
        }}>{Object.entries(clip.revisions).map(([key,r],i)=><option key={key} value={key}>第 {i+1} 版 · {r.reanchor ? "人工重锚" : r.association_version === "coach-target-only-v1" ? "只选人" : "跟踪分析"}</option>)}</select></label>}
        <label>画面 <select className="app-select" value={view} onChange={e=>setView(e.target.value)}>
          <option value="original">原图</option><option value="boxes">人物框</option><option value="pose">框和骨架</option>
        </select></label>
        {frame.seek_time === null ? <span>源时间不可安全跳转</span> : <button className={control} onClick={()=>jump()}>跳到播放器</button>}
      </div>
      {rows && <p data-testid="clip-coverage" style={{margin:0}}>全片 {coverage(rows)}</p>}
      {rows && coachRange && <p data-testid="clip-action-coverage" style={{margin:0}}>本动作 {coverage(rows.slice(coachRange[0],coachRange[1]+1))}</p>}
      {rows && revisionKey === clip.active_revision && !editing && !cropping && !!clip.local_comparison?.length &&
        <section aria-label="局部对照" style={{display:'grid',gap:8}}>
          <p style={{margin:0}}><strong>局部对照</strong> · 只在本机回看。中途跟丢了，不能判断整段动作。</p>
          <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8,maxWidth:480}}>
            {clip.local_comparison.map(i=>{
              const sample = clip.frames[i];
              const [x,y,right,bottom] = rows[i].box!;
              return <button key={i} type="button" className={control} aria-pressed={index===i} disabled={!!busy}
                style={{display:'grid',gap:4,minWidth:0,padding:4,height:'auto',whiteSpace:'normal'}}
                onClick={()=>{setIndex(i);setView('boxes');setPlaying(false);setLoop(null);setLinkedTime(sample.seek_time);}}>
                <svg aria-hidden="true" viewBox={`${x} ${y} ${right-x} ${bottom-y}`} style={{width:'100%',height:180,overflow:'hidden'}}>
                  <image href={`/api${base}/${clip.key}/image/${i}`} width={sample.width} height={sample.height}/>
                </svg>
                <span>F{i+1} · {sample.seek_time?.toFixed(3)} 秒</span>
              </button>;
            })}
          </div>
        </section>}
      {rows && revisionKey && revisionKey === clip.active_revision && clip.review_range && !editing &&
        <section aria-label="动作代表时刻" style={{display:"grid",gap:8}}>
          <div><button className={control} disabled={!!busy} onClick={()=>void prepareRepresentatives(clip.key,revisionKey,clip.review_range!)}>准备动作前、中、后</button></div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {clip.review_representatives?.map((i, phase)=>{
              const label = ["前段", "中段", "后段"][phase];
              if (i === null) return <span key={label}>{label} · 无采样</span>;
              const sample = clip.frames[i], saved = rows[i];
              const status = saved.technical?.confirmed ? "已核对量值" : saved.pose?.connections.length ? "有骨架 · 待核对" :
                sample.candidates.length ? "有候选 · 无骨架" : sample.detection ? "无可用人物框" : "待准备";
              return <button key={label} className={control} aria-current={i === index ? "true" : undefined} disabled={!!busy}
                onClick={()=>{setPlaying(false);setIndex(i);setView("pose");}}>
                {label} · {sample.playback_time.toFixed(3)} 秒 · {status}
              </button>;
            })}
          </div>
        </section>}
      {rows && revision && coachRange && revisionKey && !editing &&
        <ClipCoach onNotes={onNotes} key={JSON.stringify([clip.key,revisionKey,coachRange,crop,rows.map(r=>[r.status,r.box,r.technical])])}
          endpoint={`${base}/${clip.key}/coach`} revision={revisionKey} hasCrop={!!crop} readOnly={historical}
          sequenceImage={clip.jump_sequences?.[revisionKey]?.[coachRange.join(":")]?.coach_image}
          onHistoryChange={()=>{setHistoryRefresh(n=>n+1);onHistoryChange?.();}}
          currentFrame={{index,time:frame.seek_time}}
          checkpoints={Array.from(new Set(Array.from({length:9},(_,n)=>{
            const [first,last]=coachRange;
            return first+(n===4 ? Math.floor((last-first)/2) : Math.round((last-first)*n/8));
          }))).flatMap(i=>{
            const frame=clip.frames[i];
            return frame.seek_time === null ? [] : [{index:i,time:frame.seek_time,image:`/api${base}/${clip.key}/image/${i}`,
              width:frame.width,height:frame.height,bound:!!rows[i].box}];
          })}
          onCrop={(i)=>{setIndex(i ?? revision.choice.index);setPlaying(false);setError("");setBox(crop ?? null);setCropping(true);setEditing(true);setView("boxes");}}
          onEvidence={(i,time)=>{
            setPlaying(false);setView("original");
            if (i !== null) {
              setIndex(i);
              const sec=clip.frames[i]?.seek_time;
              if(sec!=null)jump(sec);else sourcePanel.current?.scrollIntoView({block:'nearest'});
            } else if (time != null) {
              setIndex(clip.frames.reduce((best, f, n)=>Math.abs((f.seek_time ?? Infinity)-time)<Math.abs((clip.frames[best].seek_time ?? Infinity)-time) ? n : best,0));
              jump(time);
            }
          }}/>}
      <div style={{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}}>
        <button className={control} aria-label="上一采样帧" disabled={!!busy || index===0 || editing} onClick={()=>{setPlaying(false);setIndex(index-1);}}>‹</button>
        <input type="range" aria-label="采样时间线" min={0} max={clip.frames.length-1} value={index} disabled={!!busy || editing}
          onChange={e=>{setPlaying(false);setIndex(Number(e.target.value));}} />
        <button className={control} aria-label="下一采样帧" disabled={!!busy || index===clip.frames.length-1 || editing} onClick={()=>{setPlaying(false);setIndex(index+1);}}>›</button>
        <button className={control} disabled={!!busy || editing} onClick={()=>{if (!playing && index===clip.frames.length-1) setIndex(0);setLoop(null);setPlaying(!playing);}}>{playing ? "暂停采样" : "播放采样"}</button>
        {revision && row?.segment && row.pose?.connections.length ? <button className={control} disabled={!!busy || editing || playing} onClick={()=>{
          let first=index, last=index;
          while (revision.rows[first-1]?.pose?.connections.length && revision.rows[first-1].segment===row.segment) first--;
          while (revision.rows[last+1]?.pose?.connections.length && revision.rows[last+1].segment===row.segment) last++;
          setIndex(first);setLoop([first,last]);setView("pose");setPlaying(true);
        }}>循环本段骨架</button> : null}
        <strong data-testid="clip-time">{frame.playback_time.toFixed(3)} 秒 · {index+1}/{clip.frames.length}</strong>
      </div>
      {!editing && <div ref={rangePanel} aria-label="动作范围" style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        <button className={control} disabled={!!busy} onClick={()=>{setPlaying(false);setRangeStart(index);}}>设为动作起点</button>
        <button className={control} disabled={!!busy} onClick={()=>{setPlaying(false);setRangeEnd(index);}}>设为动作终点</button>
        <span>{rangeStart === null ? "未定" : `${clip.frames[rangeStart].playback_time.toFixed(3)} 秒`} 至 {rangeEnd === null ? "未定" : `${clip.frames[rangeEnd].playback_time.toFixed(3)} 秒`}</span>
        <button className={control} disabled={!!busy || rangeStart === null || rangeEnd === null || rangeStart >= rangeEnd}
          onClick={()=>void saveReviewRange()}>保存动作范围</button>
        {clip.review_range && <button className={control} disabled={!!busy || playing} onClick={()=>{
          const bounds=clip.review_range!;setIndex(bounds[0]);setLoop(bounds);setView("pose");setPlaying(true);
        }}>循环动作范围</button>}
        <span>阶段为人工标记 · 未自动判定跳种或周数</span>
      </div>}
      {!revision && !editing && <button className={control} disabled={!!busy} onClick={()=>void prepare(frame.playback_time,"saved")}>在此检测并选人</button>}
      {!editing && !historical && revisionKey && revision?.association_version === "coach-target-only-v1" &&
        <button className={control} disabled={!!busy} onClick={()=>{setPlaying(false);void analyze(revisionKey);}}>跟踪并分析这段</button>}
      {!editing && <button className={control} disabled={!!busy} onClick={()=>{
        setPlaying(false);setSelectionOnly(true);setReanchor(false);setParent(null);setSingleFrame(false);
        setEditing(true);setChoice(null);setBox(null);setView("boxes");
      }}>只选人，不跑骨架</button>}
      {revision && Object.keys(clip.annotations).length > 0 && <section aria-label="已保存采样标记" style={{display:"grid",gap:8}}>
        {Object.entries(clip.annotations).map(([key, annotation])=>{
          const i=Number(key), sample=clip.frames[i];
          return <div key={key}>
            <button className={control} disabled={!!busy || editing} aria-current={i===index ? "true" : undefined}
              onClick={()=>{setPlaying(false);setIndex(i);jump(sample.seek_time);}}>
              {sample.seek_time === null ? "查看原帧" : "回看原片"} · {(sample.seek_time ?? sample.playback_time).toFixed(3)} 秒 · 帧 {i+1} · {stages[annotation.stage as keyof typeof stages] ?? stages.unmarked}
            </button>
            {annotation.note && <p style={{marginBlock:"4px 0",overflowWrap:"anywhere"}}>人工备注：{annotation.note}</p>}
          </div>;
        })}
      </section>}
      <details className="sample-frame-tools"><summary>逐帧工具</summary>
      <div aria-label="采样帧状态" className="sample-frame-grid">
        {clip.frames.map((sample,i)=>{const r=rows?.[i]; return <button key={i} type="button" disabled={!!busy || editing} aria-label={`采样帧 ${i+1}`}
          title={`${sample.playback_time.toFixed(3)} 秒 · ${r ? statuses[r.status] : "待选人"}`} aria-pressed={i===index}
          onClick={()=>{setPlaying(false);setIndex(i);}} style={{border:i===index ? "2px solid #0f172a" : "1px solid #94a3b8",
            background:clip.annotations[String(i)] ? "#a5b4fc" : r?.pose?.connections.length ? r.status==="manual_keyframe" ? "#a5f3fc" : "#86efac" : r?.box ? "#fde68a" : "#e2e8f0"}}>{i+1}</button>;})}
      </div>
      </details>
      {!editing && rows && (() => {
        const gaps=rows.flatMap((r,i)=>!r.box && (i===0 || !!rows[i-1].box) ? [i] : []);
        return gaps.length>0 && <div className="track-gaps" aria-label="人物追踪缺口">
          <strong>这些时刻没认出孩子</strong>
          {gaps.map(i=><button type="button" key={i} className={control} onClick={()=>{
            setPlaying(false);setIndex(i);jump(clip.frames[i].seek_time);
          }}>{clip.frames[i].playback_time.toFixed(2)} 秒</button>)}
        </div>;
      })()}
      {cropping && <p>拖出浅绿送审范围。保留本课选中滑手的全身、冰面和移动空间，避开其他人物；按实际短片核对整段。</p>}
      <div ref={sourcePanel} data-testid="clip-source-panel" style={{position:"relative", width:`min(100%, ${Math.round(680*frame.width/frame.height)}px, ${frame.width}px)`, aspectRatio:`${frame.width}/${frame.height}`, background:"#e2e8f0"}}>
        <img data-testid="clip-original" src={`/api${base}/${clip.key}/image/${index}`} width={frame.width} height={frame.height} alt="采样原帧"
          style={{width:"100%", height:"auto", display:"block"}} draggable={false}/>
        {showBoxes && <svg aria-label="采样帧人物框和骨架" viewBox={`0 0 ${frame.width} ${frame.height}`}
          style={{position:"absolute", inset:0, width:"100%", height:"100%", touchAction:"none", pointerEvents:editing ? "auto" : "none"}}
          onPointerDown={e=>{if (!editing || (!cropping && frame.candidates.length) || busy || e.button!==0) return;
            const r=e.currentTarget.getBoundingClientRect();
            const p:[number,number]=[Math.round((e.clientX-r.left)*frame.width/r.width),Math.round((e.clientY-r.top)*frame.height/r.height)];
            e.currentTarget.setPointerCapture(e.pointerId);setDrawing(p);draw(e,p);}}
          onPointerMove={e=>{if(drawing) draw(e,drawing);}} onPointerUp={e=>{if(drawing) draw(e,drawing);setDrawing(null);}}>
          {editing && !cropping && frame.candidates.map(([x,y,r,b],i)=><g key={i}>
            <rect data-testid={`clip-candidate-${i}`} x={x} y={y} width={r-x} height={b-y} fill={editing ? "transparent" : "none"}
              stroke="#22d3ee" strokeWidth={2} vectorEffect="non-scaling-stroke" onClick={()=>{if (editing && !cropping) {setChoice(i);setBox(null);}}}/>
            <text x={x} y={Math.max(22,y-6)} fill="#67e8f9" stroke="#0f172a" strokeWidth={4} paintOrder="stroke"
              pointerEvents="none" fontSize={Math.max(20,frame.height/40)}>{i+1}</text>
          </g>)}
          {currentBox && <rect data-testid="clip-selected-box" x={currentBox[0]} y={currentBox[1]} width={currentBox[2]-currentBox[0]}
            height={currentBox[3]-currentBox[1]} fill="none" stroke="#facc15" strokeWidth={3} vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
          {cropping && box && <rect data-testid="clip-coach-crop" x={box[0]} y={box[1]} width={box[2]-box[0]}
            height={box[3]-box[1]} fill="none" stroke="#4ade80" strokeDasharray="6 3" strokeWidth={3} vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
          {displayPose?.connections.map(([a,b])=>{const p=joints.get(a)!, q=joints.get(b)!;return <line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y}
            stroke={uncertainDistal.has(a)||uncertainDistal.has(b)?"#fde68a":"#4ade80"}
            strokeDasharray={uncertainDistal.has(a)||uncertainDistal.has(b)?"4 3":undefined} strokeWidth={2.5} vectorEffect="non-scaling-stroke"/>;})}
          {[...joints.values()].map(p=><circle key={p.id} cx={p.x} cy={p.y} r={checkJoints.includes(p.id) ? 7 : Math.max(2,frame.height/350)}
            fill={checkJoints.includes(p.id) ? "#f472b6" : "white"} stroke="#166534"/>)}
        </svg>}
      </div>
      {cropping ? <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button className={control} disabled={!!busy || !box || box[2]<=box[0] || box[3]<=box[1]} onClick={()=>void saveCoachCrop()}>保存送审圈定</button>
        <button className={control} disabled={!!busy} onClick={()=>{setCropping(false);setEditing(false);setError("");setView("pose");}}>取消圈定</button>
      </div> : editing ? <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        {frame.candidates.map((_,i)=><button key={i} className={control} aria-pressed={choice===i} disabled={!!busy}
          onClick={()=>{setChoice(i);setBox(null);}}>选择人物 {i+1}</button>)}
        {!frame.candidates.length && <span>{selectionOnly ? "手绘人物框" : "YOLO 未检出 · 可在原图手绘人物框"}</span>}
        <button className={control} disabled={!!busy || (choice===null && (singleFrame || !box || box[2]<=box[0] || box[3]<=box[1]))}
          onClick={()=>void (singleFrame ? saveSinglePose() : analyze())}>{selectionOnly ? "保存本次选人" : singleFrame ? "保存这一帧的骨架" : reanchor ? "从这里重锚" : "分析这段"}</button>
        <button className={control} disabled={!!busy} onClick={()=>{setEditing(false);setSelectionOnly(false);setSingleFrame(false);setError("");setView("pose");}}>取消改选</button>
      </div> : row && revision && <>
        <p role="status" data-testid="clip-frame-status" style={{margin:0}}>{row.identity_scope === "representative_same_frame" ? "代表帧 · 通过邻帧身份核验" : statuses[row.status]}
          {row.source && ` · ${row.source==="manual_box" ? "手绘框" : "YOLO 框"}`}
          {row.pose?.connections.length ? " · 骨架待目视核对；腕踝和手脚的黄虚线不作测量" : " · 无可用骨架"}
          {!!row.pose?.omitted_outside_crop?.length && ` · ${row.pose.omitted_outside_crop.length} 个框外点已省略`}
          {reasons[row.pose?.reason ?? row.reason] && ` · ${reasons[row.pose?.reason ?? row.reason]}`}</p>
        {row.technical && revisionKey === clip.active_revision && <div aria-label="同帧技术核对">
          <p>{row.technical.confirmed ? `已人工核对${row.technical.confirmed === "left" ? "左" : "右"}肩髋 · 不验证连续身份` : "肩髋待人工核对 · 不计入技术测量"}</p>
          {row.technical.sides.map(side=><button key={side} className={control} disabled={!!busy} aria-pressed={checkedSide===side}
            onClick={()=>{setPlaying(false);setView("pose");setChecking({binding:row.technical!.binding,side});}}>
            对照{side === "left" ? "左" : "右"}肩髋
          </button>)}
          {(checkedSide || row.technical.confirmed) && <button className={control} disabled={!!busy || (checkedSide != null && view !== "pose")}
            onClick={async()=>{
              const side = checkedSide && checkedSide !== row.technical!.confirmed ? checkedSide : null;
              setBusy("技术核对");setError("");
              try {
                const {data} = await apiClient.put<State>(`${base}/${clip.key}/technical-confirmation/${index}`, {
                  revision:revisionKey, evidence_binding:row.technical!.binding, side,
                });
                setState({...data, active:clip.key});setChecking(undefined);
              } catch(e) {setError(describeRequestError(e));}
              finally {setBusy("");}
            }}>{checkedSide && checkedSide !== row.technical.confirmed ? "确认同一滑手且粉色肩髋点贴合" : "撤销本帧技术核对"}</button>}
        </div>}
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {revision.choice.index===index && <button className={control} disabled={!!busy} onClick={()=>{
            setReanchor(revision.reanchor);setSingleFrame(false);setParent(revision.parent);setEditing(true);setChoice(null);setBox(null);setView("boxes");
          }}>在锚点改选</button>}
          {(reanchorStatus === "target_unconfirmed" || reanchorStatus === "not_detected") && <button className={control} disabled={!!busy}
            onClick={()=>void prepare(frame.playback_time,"reanchor")}>在此重新选人</button>}
          {revisionKey === clip.active_revision && !revision.rows[index].pose?.connections.length && frame.candidates.length > 0 &&
            <button className={control} disabled={!!busy} onClick={()=>{
              setPlaying(false);setError("");setSingleFrame(true);setEditing(true);setChoice(null);setBox(null);setView("boxes");
            }}>只给这帧选人</button>}
        </div>
        <label>采样帧阶段 <select className="app-select" value={mark.stage} onFocus={()=>setPlaying(false)} onChange={e=>setMark({...mark,stage:e.target.value})}
          disabled={!!busy}>{Object.entries(stages).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>采样帧备注 <textarea className="app-input" value={mark.note} rows={2} maxLength={2000} disabled={!!busy} onFocus={()=>setPlaying(false)}
          onChange={e=>setMark({...mark,note:e.target.value})}/></label>
        <div><button className={control} disabled={!!busy} onClick={()=>void saveMark()}>保存为关键帧</button></div>
        {notice && <p role="status" style={{margin:0}}>{notice}</p>}
      </>}
    </>}
  </section>;
}
