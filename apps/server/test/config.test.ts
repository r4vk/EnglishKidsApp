import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, workerProblems } from "../src/config.js";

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
    ["mock ai", { EK_AI_PROVIDER: "mock" }, "EK_AI_PROVIDER"],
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
      expect((e as ConfigError).problems.length).toBeGreaterThanOrEqual(4);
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

describe("secrets from files (Docker secrets)", () => {
  const files: Record<string, string> = {
    "/run/secrets/openai_api_key": "sk-from-file\n",
    "/run/secrets/db_url": "postgres://englishkids:fromfile@db:5432/englishkids_prod\n",
    "/run/secrets/empty": "\n",
  };
  const read = (path: string) => {
    const v = files[path];
    if (v === undefined) throw new Error(`ENOENT: no such file, open '${path}'`);
    return v;
  };
  const { EK_OPENAI_API_KEY: _k, ...prodNoKey } = prodOk;

  it("reads EK_OPENAI_API_KEY_FILE and trims the trailing newline", () => {
    const c = loadConfig({ ...prodNoKey, EK_OPENAI_API_KEY_FILE: "/run/secrets/openai_api_key" }, read);
    expect(c.openaiApiKey).toBe("sk-from-file");
  });

  it("reads EK_DATABASE_URL_FILE", () => {
    const c = loadConfig({ ...prodOk, EK_DATABASE_URL: undefined, EK_DATABASE_URL_FILE: "/run/secrets/db_url" }, read);
    expect(c.databaseUrl).toBe("postgres://englishkids:fromfile@db:5432/englishkids_prod");
  });

  it("refuses a value and a file for the same variable", () => {
    expect(() => loadConfig({ ...prodOk, EK_OPENAI_API_KEY_FILE: "/run/secrets/openai_api_key" }, read)).toThrowError(
      expect.objectContaining({ problems: [expect.stringContaining("EK_OPENAI_API_KEY and EK_OPENAI_API_KEY_FILE")] }),
    );
  });

  it("names the variable, never the content, when the file is missing or empty", () => {
    for (const path of ["/run/secrets/nope", "/run/secrets/empty"]) {
      try {
        loadConfig({ ...prodNoKey, EK_OPENAI_API_KEY_FILE: path }, read);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(ConfigError);
        const text = (e as ConfigError).problems.join(" ");
        expect(text).toContain("EK_OPENAI_API_KEY_FILE");
        expect(text).not.toContain("sk-");
      }
    }
  });
});

it("prod starts without Cloudflare Access settings (the panel stays closed until they are set)", () => {
  const c = loadConfig({ ...prodOk, EK_CF_ACCESS_AUD: undefined, EK_CF_ACCESS_TEAM_DOMAIN: undefined });
  expect(c.cfAccessAud).toBeNull();
});

describe("the OpenAI key belongs to the worker", () => {
  const { EK_OPENAI_API_KEY: _k, ...noKey } = prodOk;

  it("the app starts in prod without a key (it never calls OpenAI)", () => {
    expect(loadConfig(noKey).openaiApiKey).toBeNull();
  });

  it("the worker refuses openai without a key", () => {
    expect(workerProblems(loadConfig(noKey))).toEqual([expect.stringContaining("EK_OPENAI_API_KEY")]);
    expect(workerProblems(loadConfig(prodOk))).toEqual([]);
    expect(workerProblems(loadConfig({}))).toEqual([]); // mock needs no key
  });
});
