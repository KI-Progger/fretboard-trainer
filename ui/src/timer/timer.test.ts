import { describe, expect, it } from "vitest";
import { clampMinutes, formatLeft, pauseTimer, resumeTimer, startTimer, tickTimer } from "./timer";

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
