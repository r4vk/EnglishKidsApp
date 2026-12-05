import { describe, expect, it } from "vitest";
import { openaiProvider } from "../src/ai/openai-provider.js";
import { AiError, type Meter } from "../src/ai/provider.js";
import { loadConfig } from "../src/config.js";
import { fakeFetch, json } from "./helpers/fake-fetch.js";

const API = "https://api.openai.com/v1";
const base = loadConfig({}).openai;
const image = new Uint8Array([1, 2, 3]);
const scoreInput = {
  word: "apple",
  hint: "the fruit",
  scene: "a red apple",
  title: "Red apple",
  image,
  mime: "image/webp",
};

const chatReply = (content: string, usage = { prompt_tokens: 1000, completion_tokens: 100 }) =>
  json({ choices: [{ message: { content } }], usage });

function provider(f: typeof fetch, config = base) {
  return openaiProvider({ apiKey: "sk-test", config, fetch: f });
}

describe("OpenAI provider", () => {
  it("scoreImage sends the image as a data URL and parses the JSON score", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply('{"score":8,"reason":"Wyraźne jabłko."}')]]);
    const meter: Meter = { usd: 0 };
    expect(await provider(f).scoreImage(scoreInput, meter)).toEqual({ score: 8, reason: "Wyraźne jabłko." });
    const body = f.calls[0]!.body as { model: string; messages: { content: unknown }[] };
    expect(body.model).toBe("gpt-5-mini");
    expect(JSON.stringify(body.messages)).toContain("data:image/webp;base64,AQID");
    expect(JSON.stringify(body.messages)).toContain("apple");
    expect(f.calls[0]!.headers.get("authorization")).toBe("Bearer sk-test");
  });

  it("scoreImage judges the picture against the scene, not as one object (adjectives, verbs)", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply('{"score":8,"reason":"x"}')]]);
    await provider(f).scoreImage(
      { ...scoreInput, word: "old", scene: "an old grandpa with a walking stick" },
      {
        usd: 0,
      },
    );
    const text = JSON.stringify(f.calls[0]!.body);
    expect(text).toContain("an old grandpa with a walking stick");
    expect(text).not.toContain("one clear object");
  });

  it("depict asks for a scene and a search query that show the word, and charges tokens", async () => {
    const f = fakeFetch([
      [
        `${API}/chat/completions`,
        chatReply('{"scene":" a big elephant next to a tiny mouse ","query":" big elephant small mouse "}'),
      ],
    ]);
    const meter: Meter = { usd: 0 };
    expect(await provider(f).depict({ word: "big", hint: "po polsku: duży" }, meter)).toEqual({
      scene: "a big elephant next to a tiny mouse",
      query: "big elephant small mouse",
    });
    const body = f.calls[0]!.body as { response_format: { type: string } };
    expect(body.response_format.type).toBe("json_schema");
    const text = JSON.stringify(body);
    expect(text).toContain('\\"big\\"');
    expect(text).toContain("po polsku: duży");
    expect(text).toMatch(/adjective/i);
    expect(meter.usd).toBeGreaterThan(0);
  });

  it("a depict reply without a scene or query is an AiError", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply('{"scene":"","query":"x"}')]]);
    await expect(provider(f).depict({ word: "big", hint: null }, { usd: 0 })).rejects.toThrow(AiError);
  });

  it("scoreImage clamps a score outside 0-10", async () => {
    const high = fakeFetch([[`${API}/chat/completions`, chatReply('{"score":14,"reason":"x"}')]]);
    const low = fakeFetch([[`${API}/chat/completions`, chatReply('{"score":-2,"reason":"x"}')]]);
    expect((await provider(high).scoreImage(scoreInput, { usd: 0 })).score).toBe(10);
    expect((await provider(low).scoreImage(scoreInput, { usd: 0 })).score).toBe(0);
  });

  it("scoreImage counts the cost from usage", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply('{"score":5,"reason":"x"}')]]);
    const meter: Meter = { usd: 0.001 };
    await provider(f).scoreImage(scoreInput, meter);
    expect(meter.usd).toBeCloseTo(0.00145, 6);
  });

  it("a reply without a score is an AiError", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply("I cannot see the picture")]]);
    await expect(provider(f).scoreImage(scoreInput, { usd: 0 })).rejects.toThrow(AiError);
  });

  it("translate posts a chat completion with a JSON schema and charges tokens", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply('{"translation":"  Pencil Case "}')]]);
    const meter: Meter = { usd: 0 };
    expect(await provider(f).translate({ text: "piórnik", from: "pl" }, meter)).toBe("pencil case");
    const body = f.calls[0]!.body as {
      model: string;
      response_format: { type: string; json_schema: { schema: { required: string[] } } };
      messages: unknown;
    };
    expect(body.model).toBe("gpt-5-mini");
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.schema.required).toEqual(["translation"]);
    const prompt = JSON.stringify(body.messages);
    expect(prompt).toContain("Polish");
    expect(prompt).toContain("British English");
    expect(prompt).toContain("piórnik");
    expect(prompt).toMatch(/no article/i);
    expect(meter.usd).toBeCloseTo(0.00045, 6);
  });

  it("translate English to Polish asks for Polish", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply('{"translation":"kot"}')]]);
    expect(await provider(f).translate({ text: "cat", from: "en" }, { usd: 0 })).toBe("kot");
    expect(JSON.stringify((f.calls[0]!.body as { messages: unknown }).messages)).toContain("into Polish");
  });

  it("a translate reply without a translation is an AiError", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, chatReply("sorry")]]);
    await expect(provider(f).translate({ text: "kot", from: "pl" }, { usd: 0 })).rejects.toThrow(AiError);
  });

  it("an HTTP error becomes an AiError with the API message", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, json({ error: { message: "Rate limit" } }, 429)]]);
    await expect(provider(f).scoreImage(scoreInput, { usd: 0 })).rejects.toThrow("OpenAI 429: Rate limit");
  });

  it("generateImages asks for two 1024 images and decodes them", async () => {
    const png = Buffer.from("png-bytes");
    const f = fakeFetch([
      [`${API}/images/generations`, json({ data: [{ b64_json: png.toString("base64") }, { b64_json: "AAEC" }] })],
    ]);
    const meter: Meter = { usd: 0 };
    const out = await provider(f).generateImages({ word: "kiwi", scene: "a kiwi fruit cut in half" }, meter);
    expect(out.map((b) => Buffer.from(b).toString("base64"))).toEqual([png.toString("base64"), "AAEC"]);
    expect(f.calls[0]!.body).toMatchObject({ model: "gpt-image-2", n: 2, size: "1024x1024", quality: "medium" });
    expect(String((f.calls[0]!.body as { prompt: string }).prompt)).toContain("a kiwi fruit cut in half");
    expect(meter.usd).toBeCloseTo(0.106, 6);
  });

  it("speak in speech mode posts instructions and returns the mp3 bytes", async () => {
    const f = fakeFetch([[`${API}/audio/speech`, new Response(new Uint8Array([0xff, 0xfb, 1]))]]);
    const meter: Meter = { usd: 0 };
    expect([...(await provider(f).speak("apple", meter))]).toEqual([0xff, 0xfb, 1]);
    expect(f.calls[0]!.body).toMatchObject({
      model: "gpt-4o-mini-tts",
      voice: "fable",
      input: "apple",
      response_format: "mp3",
    });
    expect(String((f.calls[0]!.body as { instructions: string }).instructions)).toMatch(/British/);
    expect(meter.usd).toBeCloseTo(0.002, 6);
  });

  it("speak in chat-audio mode decodes the base64 audio", async () => {
    const f = fakeFetch([[`${API}/chat/completions`, json({ choices: [{ message: { audio: { data: "//sB" } } }] })]]);
    const config = { ...base, ttsMode: "chat-audio" as const, ttsModel: "gpt-audio-1.5" };
    expect([...(await provider(f, config).speak("apple", { usd: 0 }))]).toEqual([0xff, 0xfb, 1]);
    expect(f.calls[0]!.body).toMatchObject({
      model: "gpt-audio-1.5",
      modalities: ["text", "audio"],
      audio: { voice: "fable", format: "mp3" },
    });
  });
});
