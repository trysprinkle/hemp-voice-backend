import { describe, expect, it } from "vitest";
import { backoffSeconds, decideFailureTransition } from "@/lib/jobs";

describe("backoffSeconds", () => {
  it("grows exponentially and caps at the final step", () => {
    expect(backoffSeconds(1)).toBe(60);
    expect(backoffSeconds(2)).toBe(300);
    expect(backoffSeconds(3)).toBe(900);
    expect(backoffSeconds(4)).toBe(3600);
    expect(backoffSeconds(5)).toBe(21600);
    expect(backoffSeconds(99)).toBe(21600);
    expect(backoffSeconds(0)).toBe(60);
  });
});

describe("decideFailureTransition", () => {
  it("retries transient failures until max attempts", () => {
    expect(decideFailureTransition(1, 6, false)).toEqual({
      status: "pending",
      delaySeconds: 60,
    });
    expect(decideFailureTransition(5, 6, false)).toEqual({
      status: "pending",
      delaySeconds: 21600,
    });
  });

  it("moves to dead at max attempts", () => {
    expect(decideFailureTransition(6, 6, false).status).toBe("dead");
    expect(decideFailureTransition(7, 6, false).status).toBe("dead");
  });

  it("moves to dead immediately on permanent failures", () => {
    expect(decideFailureTransition(1, 6, true).status).toBe("dead");
  });
});
