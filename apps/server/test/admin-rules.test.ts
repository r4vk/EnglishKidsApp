import { describe, expect, it } from "vitest";
import { canPublish, isVisible, wordStatus } from "../src/admin/rules.js";

describe("word status", () => {
  it("status follows the assets and the approval", () => {
    expect(wordStatus({ hasImage: false, hasAudio: true, approved: false })).toBe("pending");
    expect(wordStatus({ hasImage: true, hasAudio: false, approved: true })).toBe("pending");
    expect(wordStatus({ hasImage: true, hasAudio: true, approved: false })).toBe("needs_review");
    expect(wordStatus({ hasImage: true, hasAudio: true, approved: true })).toBe("approved");
  });
});

describe("publishing", () => {
  const visible = { status: "approved" as const, imageAssetId: 1, audioAssetId: 2 };
  it("a visible word is approved and complete", () => {
    expect(isVisible(visible)).toBe(true);
    expect(isVisible({ ...visible, audioAssetId: null })).toBe(false);
    expect(isVisible({ ...visible, status: "needs_review" })).toBe(false);
  });
  it("publishing needs two visible words", () => {
    expect(canPublish([visible, { ...visible, status: "needs_review" }])).toBe(false);
    expect(canPublish([visible, visible])).toBe(true);
  });
});
