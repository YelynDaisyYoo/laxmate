import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DrillDiagram } from "./drill-diagram";

const diagram = {
  v: 1,
  court: "open",
  players: [{ id: "P", side: "a", at: [10, 27] }],
  steps: [{ moves: [{ who: "P", to: [40, 27] }] }, { moves: [{ who: "P", to: [80, 27] }] }],
  alt: "한 명이 달리는 모습",
};
const steps = [
  { title: null, text: "첫 번째 달리기" },
  { title: null, text: "두 번째 달리기" },
];

afterEach(() => vi.useRealTimers());

describe("DrillDiagram", () => {
  it("shows one button per step and the chosen step's text", () => {
    const seen: number[] = [];
    render(<DrillDiagram diagram={diagram} steps={steps} onStepChange={(i) => seen.push(i)} />);
    expect(screen.getByRole("img", { name: "한 명이 달리는 모습" })).toBeTruthy();
    expect(screen.getByText(/첫 번째 달리기/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "2단계" }));
    expect(screen.getByText(/두 번째 달리기/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "2단계" }).getAttribute("aria-current")).toBe("step");
    expect(seen).toEqual([1]);
  });

  it("plays through every step and stops at the end", () => {
    vi.useFakeTimers();
    render(<DrillDiagram diagram={diagram} steps={steps} />);
    fireEvent.click(screen.getByRole("button", { name: "재생" }));
    expect(screen.getByRole("button", { name: "멈춤" })).toBeTruthy();
    for (let i = 0; i < 10; i++) act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("button", { name: "재생" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "2단계" }).getAttribute("aria-current")).toBe("step");
  });

  it("renders nothing for a missing or unknown diagram", () => {
    const { container } = render(<DrillDiagram diagram={null} steps={steps} />);
    expect(container.innerHTML).toBe("");
  });
});
