import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampMinutes, formatLeft, pauseTimer, resumeTimer, startTimer, tickTimer, timer } from "./timer";

describe("Übungstimer", () => {
  it("läuft nach der eingestellten Zeit ab", () => {
    const s = startTimer(5, 1000);
    expect(tickTimer(s, 1000 + 299_000)).toMatchObject({ phase: "running", leftMs: 1000 });
    expect(tickTimer(s, 1000 + 999_000)).toMatchObject({ phase: "done", leftMs: 0 });
  });

  it("Pause hält die Restzeit an", () => {
    const paused = pauseTimer(startTimer(1, 0), 20_000);
    expect(paused).toMatchObject({ phase: "paused", leftMs: 40_000 });
    expect(tickTimer(paused, 500_000)).toBe(paused);
    const resumed = resumeTimer(paused, 500_000);
    expect(tickTimer(resumed, 510_000).leftMs).toBe(30_000);
  });

  it("zeigt 0:00 erst am Ende und begrenzt die Minuten", () => {
    expect(formatLeft(60_000)).toBe("1:00");
    expect(formatLeft(200)).toBe("0:01");
    expect(formatLeft(0)).toBe("0:00");
    expect([clampMinutes(0), clampMinutes(999), clampMinutes("x"), clampMinutes(NaN)]).toEqual([1, 240, 20, 20]);
  });
});

describe("Timer an die Übung gebunden", () => {
  const stop = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    stop.mockReset();
    timer.reset();
    timer.setExercise({ start: () => timer.exerciseStarted(), stop });
    timer.setLinkMinutes(1);
  });
  afterEach(() => {
    timer.reset();
    timer.setExercise(null);
    timer.setLinkMinutes(null);
    vi.useRealTimers();
  });

  it("startet mit der Übung und beendet sie nach Ablauf", () => {
    timer.exerciseStarted();
    expect(timer.get().phase).toBe("running");
    vi.advanceTimersByTime(59_000);
    expect(stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(stop).toHaveBeenCalledTimes(1);
    timer.exerciseEnded(); // die beendete Übung meldet sich ab: der Hinweis bleibt
    expect(timer.get().phase).toBe("done");
  });

  it("Pause der Übung hält den Timer an, vorzeitiges Ende beendet ihn", () => {
    timer.startExercise();
    vi.advanceTimersByTime(20_000);
    timer.exercisePaused();
    vi.advanceTimersByTime(300_000);
    timer.exerciseStarted();
    expect(timer.get()).toMatchObject({ phase: "running", leftMs: 40_000 });
    timer.exerciseEnded();
    expect(timer.get().phase).toBe("idle");
    expect(stop).not.toHaveBeenCalled();
  });

  it("ohne Haken bleiben Timer und Übung unabhängig", () => {
    timer.setLinkMinutes(null);
    timer.exerciseStarted();
    expect(timer.get().phase).toBe("idle");
    timer.start(1);
    timer.exercisePaused();
    timer.exerciseEnded();
    expect(timer.get().phase).toBe("running");
    vi.advanceTimersByTime(61_000);
    expect(timer.get().phase).toBe("done");
    expect(stop).not.toHaveBeenCalled();
  });
});
