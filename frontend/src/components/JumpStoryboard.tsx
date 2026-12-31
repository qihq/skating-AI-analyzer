import { formatKeyframeTimestamp, JUMP_STAGE_ORDER } from "../utils/keyframeEvidence";

const storyboardStages = ["prepare", ...JUMP_STAGE_ORDER, "exit"] as const;
export type JumpStage = typeof storyboardStages[number];
export type StoryFrame = { image: string; time: number | null; frame: string; basis?: string };
type Story = Partial<Record<JumpStage, StoryFrame>>;
const labels: Record<JumpStage, string> = {
  prepare: "准备", takeoff: "起跳", "pull-in": "收紧", apex: "最高点", rotation: "空中旋转", landing: "落冰", exit: "滑出",
};

export default function JumpStoryboard({ automatic, manual, onSeek, onChange, currentIndex, disabled }: {
  automatic: Story;
  manual: Story;
  onSeek: (time: number) => void;
  onChange?: (stage: JumpStage, index: number | null) => void;
  currentIndex?: number;
  disabled?: boolean;
}) {
  function picture(frame: StoryFrame, label: string, source: string) {
    const title = `${source} · ${frame.frame} · ${frame.time === null ? "原片时间未确认" : formatKeyframeTimestamp(frame.time)}`;
    return <figure className="jump-story-frame">
      <img src={frame.image} alt={`${label} · ${frame.frame} 原图`} loading="lazy" />
      <figcaption>{title}{frame.basis && <><br/>{frame.basis}</>}</figcaption>
      {frame.time !== null && <button type="button" className="app-pill" onClick={() => onSeek(frame.time!)}
        aria-label={`回看原片 · ${label} · ${frame.frame} · ${formatKeyframeTimestamp(frame.time)}`}>回看原片</button>}
    </figure>;
  }
  return <section aria-label="跳跃分解" className="jump-storyboard">
    <h3>跳跃分解</h3>
    {onChange && currentIndex != null && <p>当前原帧：F{currentIndex + 1}</p>}
    <div className="jump-story-grid">
      {storyboardStages.map(stage => {
        const label = labels[stage], own = manual[stage], auto = automatic[stage];
        return <div key={stage} role="group" aria-label={label} className="jump-story-cell">
          <h4>{label}</h4>
          {own ? picture(own, label, "人工标记") : auto ? picture(auto, label, "自动候选") : <p>看不清／未确认</p>}
          {own && auto && <details><summary>原自动候选</summary>{picture(auto, label, "自动候选")}</details>}
          {onChange && currentIndex != null && <button type="button" className="app-pill" disabled={disabled}
            onClick={() => onChange(stage, currentIndex)} aria-label={`用当前原帧标记${label}`}>{own ? "改用当前帧" : "用当前帧"}</button>}
          {onChange && own && <button type="button" className="app-pill" disabled={disabled} onClick={() => onChange(stage, null)}
            aria-label={`撤销${label}人工标记`}>撤销</button>}
        </div>;
      })}
    </div>
  </section>;
}
