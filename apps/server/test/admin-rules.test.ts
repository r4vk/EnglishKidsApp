import { describe, expect, it } from "vitest";
import { canPublish, isVisible, pipelineStatus, wordStatus } from "../src/admin/rules.js";

describe("word status", () => {
  it("status follows the assets and the approval", () => {
    expect(wordStatus({ hasImage: false, hasAudio: true, approved: false })).toBe("pending");
    expect(wordStatus({ hasImage: true, hasAudio: false, approved: true })).toBe("pending");
    expect(wordStatus({ hasImage: true, hasAudio: true, approved: false })).toBe("needs_review");
    expect(wordStatus({ hasImage: true, hasAudio: true, approved: true })).toBe("approved");
  });
});

describe("publishing", () => {
  const visible = { status: "approved" as const, text: "cat" as string | null, imageAssetId: 1, audioAssetId: 2 };
  it("a visible word is approved and complete", () => {
    expect(isVisible(visible)).toBe(true);
    expect(isVisible({ ...visible, audioAssetId: null })).toBe(false);
    expect(isVisible({ ...visible, status: "needs_review" })).toBe(false);
  });
  it("isVisible false without text", () => {
    expect(isVisible({ ...visible, text: null })).toBe(false);
  });
  it("publishing needs two visible words", () => {
    expect(canPublish([visible, { ...visible, status: "needs_review" }])).toBe(false);
    expect(canPublish([visible, visible])).toBe(true);
  });
});

describe("pipeline status", () => {
  const complete = { hasImage: true, hasAudio: true, approved: false, active: false, failed: [] };
  it("an approved word stays approved while a job runs", () => {
    expect(pipelineStatus({ ...complete, approved: true, active: true })).toBe("approved");
  });
  it("a word with an active job is processing", () => {
    expect(pipelineStatus({ ...complete, hasAudio: false, active: true })).toBe("processing");
  });
  it("a failed pronunciation without a recording is a failure", () => {
    expect(pipelineStatus({ ...complete, hasAudio: false, failed: ["generate_audio"] })).toBe("failed");
  });
  it("a failed search no longer matters once the admin uploaded a picture", () => {
    expect(pipelineStatus({ ...complete, failed: ["find_images"] })).toBe("needs_review");
  });
  it("without jobs the status follows the assets", () => {
    expect(pipelineStatus({ ...complete, hasImage: false })).toBe("pending");
    expect(pipelineStatus(complete)).toBe("needs_review");
  });
});
