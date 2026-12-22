import {render, screen, fireEvent, within, cleanup, waitFor} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";
import {apiClient, type AnalysisDetail} from "../api/client";
import {ClipReview} from "./ClipReview";

vi.mock("../components/AppModeContext", () => ({
  useAppMode: () => ({parentPin: "1234", enterParentMode: async () => {}}),
}));

vi.mock("../utils/keyframeEvidence", async importOriginal => ({
  ...await importOriginal<typeof import("../utils/keyframeEvidence")>(),
  hasCurrentJumpStages: () => true,
  buildCurrentKeyframeEvidenceItems: () => [{key:"takeoff", imageUrl:"/whole-course.png", frameId:"F10", seekTimestamp:1}],
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("keeps jump images with the selected clip and revision", async () => {
  const row = {status:"manual_anchor", box:[1,1,2,2,1], pose:null};
  const clip = (key: string, start: number, stages: object) => ({
    key, window:[start,start+1], anchor:0, active_revision:"new", review_range:[0,1],
    frames:[start,start+1].map(time=>({playback_time:time,seek_time:time,width:10,height:10,candidates:[]})),
    revisions:{new:{choice:{index:0},rows:[row,row]},old:{choice:{index:0},rows:[row,row],saved_review_range:[0,1]}},
    review_rows:{new:[row,row],old:[row,row]}, annotations:{}, jump_story_manual:stages,
  });
  vi.spyOn(apiClient,"get").mockImplementation(async path=>path.endsWith("coach-history") ? {data:[]} : {data:{active:"a",clips:{
    a:clip("a",0,{new:{takeoff:0}}), b:clip("b",2,{old:{landing:1}}),
  }}});
  render(<ClipReview id="lesson" player={{current:null}} onMark={()=>{}} analysis={{action_type:"跳跃"} as AnalysisDetail}/>);
  const story = within(await screen.findByRole("region",{name:"跳跃分解"}));
  const picker = await screen.findByLabelText(/^片段/);
  expect(story.getAllByRole("img").map(img=>img.getAttribute("src"))).toEqual(["/api/analysis/lesson/clip-review/a/image/0"]);
  fireEvent.change(picker,{target:{value:"b"}});
  expect(story.queryByRole("img")).toBeNull();
  fireEvent.change(screen.getByLabelText("保存修订"),{target:{value:"old"}});
  expect(story.getAllByRole("img").map(img=>img.getAttribute("src"))).toEqual(["/api/analysis/lesson/clip-review/b/image/1"]);
  fireEvent.change(picker,{target:{value:"a"}});
  expect(story.getAllByRole("img").map(img=>img.getAttribute("src"))).toEqual(["/api/analysis/lesson/clip-review/a/image/0"]);
});

it('opens an exported clip and frame once the original is ready', async () => {
  window.history.replaceState(null,'','/?clip=b&revision=old&frame=1');
  const row = {status:'manual_anchor',box:[1,1,2,2,1],pose:null};
  const clip = (key: string, start: number) => ({key,window:[start,start+1],anchor:0,active_revision:'new',review_range:[0,1],
    frames:[start,start+1].map(time=>({playback_time:time,seek_time:time,width:10,height:10,candidates:[]})),
    revisions:{new:{choice:{index:0},rows:[row,row]},old:{choice:{index:0},rows:[row,row],saved_review_range:[0,1]}},
    review_rows:{new:[row,row],old:[row,row]},annotations:{}});
  vi.spyOn(apiClient,'get').mockImplementation(async path=>path.endsWith('coach-history') ? {data:[]} :
    {data:{active:'a',clips:{a:clip('a',0),b:clip('b',2)}}});
  const video=document.createElement('video');
  Object.defineProperties(video,{videoWidth:{configurable:true,value:0},videoHeight:{value:10}, currentSrc:{value:'/film?quality=original'}});
  const seek=vi.fn();
  try {
    const player = {current:{video:()=>video,pause:vi.fn(),seek}};
    const view = render(<ClipReview id="lesson" player={player} onMark={()=>{}}/>);
    expect((await screen.findByLabelText(/^片段/) as HTMLSelectElement).value).toBe('b');
    expect((screen.getByLabelText('保存修订') as HTMLSelectElement).value).toBe('old');
    expect(seek).not.toHaveBeenCalled();
    Object.defineProperty(video,'videoWidth',{value:10});
    fireEvent.loadedMetadata(video);
    expect(seek).toHaveBeenCalledWith(3);
    window.history.replaceState(null,'','/?clip=a&revision=new&frame=1');
    view.rerender(<ClipReview id="lesson" player={player} onMark={()=>{}} search="?clip=a&revision=new&frame=1"/>);
    await waitFor(()=>expect(seek).toHaveBeenLastCalledWith(1));
    expect((screen.getByLabelText(/^片段/) as HTMLSelectElement).value).toBe('a');
  } finally { window.history.replaceState(null,'','/'); }
});
