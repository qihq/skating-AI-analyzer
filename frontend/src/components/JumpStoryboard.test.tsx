import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import JumpStoryboard from "./JumpStoryboard";

afterEach(cleanup);

it("keeps replaced automatic evidence and lets the parent jump or undo", () => {
  const seek = vi.fn(), change = vi.fn();
  render(<JumpStoryboard automatic={{takeoff:{image:"/saved/auto.png", time:1, frame:"F2"}}}
    manual={{takeoff:{image:"/saved/manual.png", time:1.12, frame:"F3"}}}
    onSeek={seek} onChange={change} />);
  const takeoff = within(screen.getByRole("group", {name:"起跳"}));
  fireEvent.click(takeoff.getByRole("button", {name:/回看原片.*F3/}));
  expect(seek).toHaveBeenCalledWith(1.12);
  expect(takeoff.getByText(/自动候选.*F2/)).toBeTruthy();
  fireEvent.click(takeoff.getByRole("button", {name:"撤销起跳人工标记"}));
  expect(change).toHaveBeenCalledWith("takeoff", null);
  const apex = within(screen.getByRole("group", {name:"最高点"}));
  expect(apex.getByText("看不清／未确认")).toBeTruthy();
  expect(apex.queryByRole("img")).toBeNull();
});

it("shows a saved image without seeking when its clock is unverified", () => {
  render(<JumpStoryboard automatic={{rotation:{image:"/saved/actual.png", time:null, frame:"F6"}}}
    manual={{}} onSeek={vi.fn()} />);
  const spin = within(screen.getByRole("group", {name:"空中旋转"}));
  expect(spin.getByRole("img").getAttribute("src")).toBe("/saved/actual.png");
  expect(spin.queryByRole("button")).toBeNull();
});
