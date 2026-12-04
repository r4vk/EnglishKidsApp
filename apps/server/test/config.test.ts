import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

const prodOk = {
  EK_APP_ENV: "prod",
  EK_DATABASE_URL: "postgres://englishkids:s3cret@db:5432/englishkids_prod",
  EK_ADMIN_EMAILS: "admin@example.com",
  EK_CF_ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
  EK_CF_ACCESS_AUD: "aud123",
  EK_AI_PROVIDER: "openai",
  EK_OPENAI_API_KEY: "sk-test",
  EK_BUILD_SHA: "abc1234",
};

describe("loadConfig", () => {
  it("uses dev defaults", () => {
    const c = loadConfig({});
    expect(c).toMatchObject({ appEnv: "dev", port: 3000, aiProvider: "mock", monthlyBudgetUsd: 5 });
    expect(c.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("accepts a complete prod config", () => {
    expect(loadConfig(prodOk).adminEmails).toEqual(["admin@example.com"]);
  });

  it.each([
    ["dev database password", { EK_DATABASE_URL: "postgres://ek:dev@db:5432/x" }, "EK_DATABASE_URL"],
    ["no admin emails", { EK_ADMIN_EMAILS: "" }, "EK_ADMIN_EMAILS"],
    ["no access aud", { EK_CF_ACCESS_AUD: undefined }, "EK_CF_ACCESS_AUD"],
    ["mock ai", { EK_AI_PROVIDER: "mock" }, "EK_AI_PROVIDER"],
    ["openai without key", { EK_OPENAI_API_KEY: undefined }, "EK_OPENAI_API_KEY"],
    ["dev build sha", { EK_BUILD_SHA: "dev" }, "EK_BUILD_SHA"],
  ])("refuses prod with %s", (_name, override, problem) => {
    expect(() => loadConfig({ ...prodOk, ...override })).toThrowError(
      expect.objectContaining({ problems: expect.arrayContaining([expect.stringContaining(problem)]) }),
    );
  });

  it("reports every prod problem at once", () => {
    try {
      loadConfig({ EK_APP_ENV: "prod" });
      expect.unreachable();
    } catch (e) {
      expect((e as ConfigError).problems.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("has OpenAI model and worker defaults", () => {
    const c = loadConfig({});
    expect(c.openai).toEqual({
      visionModel: "gpt-5-mini",
      imageModel: "gpt-image-2",
      imageQuality: "medium",
      ttsMode: "speech",
      ttsModel: "gpt-4o-mini-tts",
      ttsVoice: "fable",
    });
    expect(c.workerPollMs).toBe(2000);
  });

  it("picks the chat audio model for chat-audio speech", () => {
    expect(loadConfig({ EK_OPENAI_TTS_MODE: "chat-audio" }).openai.ttsModel).toBe("gpt-audio-1.5");
    expect(loadConfig({ EK_OPENAI_TTS_MODE: "chat-audio", EK_OPENAI_TTS_MODEL: "x" }).openai.ttsModel).toBe("x");
  });

  it("rejects an unknown image quality", () => {
    expect(() => loadConfig({ EK_OPENAI_IMAGE_QUALITY: "ultra" })).toThrow(ConfigError);
  });

  it("rejects unknown app env", () => {
    expect(() => loadConfig({ EK_APP_ENV: "staging" })).toThrow(ConfigError);
  });
});
