import { describe, expect, it } from "vitest";
import { isAffirmativeConsent } from "@/lib/consent";

describe("isAffirmativeConsent", () => {
  it("accepts explicit affirmative values", () => {
    expect(isAffirmativeConsent("yes")).toBe(true);
    expect(isAffirmativeConsent("YES")).toBe(true);
    expect(isAffirmativeConsent(" yes ")).toBe(true);
    expect(isAffirmativeConsent("true")).toBe(true);
    expect(isAffirmativeConsent("1")).toBe(true);
    expect(isAffirmativeConsent("on")).toBe(true);
    expect(isAffirmativeConsent("checked")).toBe(true);
    expect(isAffirmativeConsent(true)).toBe(true);
  });

  it("rejects everything else", () => {
    expect(isAffirmativeConsent("no")).toBe(false);
    expect(isAffirmativeConsent("false")).toBe(false);
    expect(isAffirmativeConsent("")).toBe(false);
    expect(isAffirmativeConsent("0")).toBe(false);
    expect(isAffirmativeConsent("yess")).toBe(false);
    expect(isAffirmativeConsent(undefined)).toBe(false);
    expect(isAffirmativeConsent(null)).toBe(false);
    expect(isAffirmativeConsent(false)).toBe(false);
    expect(isAffirmativeConsent(1)).toBe(false);
    expect(isAffirmativeConsent({})).toBe(false);
  });
});
