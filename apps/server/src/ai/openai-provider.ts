import type { OpenAiConfig } from "../config.js";
import { AiError, type AiProvider, clampScore, type Meter } from "./provider.js";

const API = "https://api.openai.com/v1";

/** USD per 1M tokens (input, output). An unknown model is priced like gpt-5, so the budget errs high. */
const TEXT_PRICES: Record<string, [number, number]> = {
  "gpt-5-mini": [0.25, 2.0],
  "gpt-5-nano": [0.05, 0.4],
  "gpt-5": [1.25, 10.0],
};
const FALLBACK_TEXT_PRICE: [number, number] = [1.25, 10.0];
/** USD per 1024×1024 image. */
const IMAGE_PRICES = { low: 0.006, medium: 0.053, high: 0.211 } as const;
/** Speech endpoints report no usage; a cautious flat estimate per word. */
const SPEECH_COST = 0.002;

const SCORE_SCHEMA = {
  type: "object",
  properties: { score: { type: "number" }, reason: { type: "string" } },
  required: ["score", "reason"],
  additionalProperties: false,
};

const TRANSLATION_SCHEMA = {
  type: "object",
  properties: { translation: { type: "string" } },
  required: ["translation"],
  additionalProperties: false,
};

const translatePrompt = (text: string, from: "pl" | "en") =>
  from === "pl"
    ? "Translate this Polish word from a first-grade English lesson into British English. Give the single word or " +
      "short phrase a six-year-old would learn, lowercase, with no article (no a/an/the), nothing else. " +
      `Polish: "${text}". Answer as JSON: {"translation": string}.`
    : "Translate this British English word from a first-grade English lesson into Polish. Give the single word or " +
      "short phrase a Polish six-year-old would use, lowercase, nothing else. " +
      `English: "${text}". Answer as JSON: {"translation": string}.`;

const SPEAK_INSTRUCTIONS =
  "Speak in a clear, friendly British English accent, slowly and warmly, for a six-year-old learning English. " +
  "Say only the given word or phrase, nothing else.";

export function openaiProvider(opts: { apiKey: string; config: OpenAiConfig; fetch?: typeof fetch }): AiProvider {
  const doFetch = opts.fetch ?? fetch;
  const { config } = opts;

  async function post(path: string, body: unknown): Promise<Response> {
    const res = await doFetch(`${API}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${opts.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      let message = res.statusText;
      try {
        const err = (await res.json()) as { error?: { message?: string } };
        if (err.error?.message) message = err.error.message;
      } catch {}
      throw new AiError(`OpenAI ${res.status}: ${message}`);
    }
    return res;
  }

  const unexpected = () => new AiError("OpenAI: nieoczekiwana odpowiedź");

  function chargeTokens(meter: Meter, model: string, usage?: { prompt_tokens?: number; completion_tokens?: number }) {
    const [inPrice, outPrice] = TEXT_PRICES[model] ?? FALLBACK_TEXT_PRICE;
    meter.usd += ((usage?.prompt_tokens ?? 0) * inPrice + (usage?.completion_tokens ?? 0) * outPrice) / 1_000_000;
  }

  return {
    async scoreImage({ word, hint, image, mime }, meter) {
      const about = hint ? `"${word}" (${hint})` : `"${word}"`;
      const res = await post("/chat/completions", {
        model: config.visionModel,
        response_format: { type: "json_schema", json_schema: { name: "score", strict: true, schema: SCORE_SCHEMA } },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  `Rate from 0 to 10 how well this picture shows the English word ${about} to a six-year-old who ` +
                  "cannot read yet. 10 means one clear object that is unmistakably this word, with no text or letters, " +
                  "nothing scary and nothing that could be mistaken for another word. " +
                  'Answer as JSON: {"score": number, "reason": one short sentence in Polish}.',
              },
              { type: "image_url", image_url: { url: `data:${mime};base64,${Buffer.from(image).toString("base64")}` } },
            ],
          },
        ],
      });
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      chargeTokens(meter, config.visionModel, data.usage);
      let parsed: { score?: unknown; reason?: unknown };
      try {
        parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "");
      } catch {
        throw unexpected();
      }
      if (typeof parsed.score !== "number" || !Number.isFinite(parsed.score)) throw unexpected();
      return { score: clampScore(parsed.score), reason: typeof parsed.reason === "string" ? parsed.reason : "" };
    },

    async translate({ text, from }, meter) {
      const res = await post("/chat/completions", {
        model: config.visionModel,
        response_format: {
          type: "json_schema",
          json_schema: { name: "translation", strict: true, schema: TRANSLATION_SCHEMA },
        },
        messages: [{ role: "user", content: translatePrompt(text, from) }],
      });
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      chargeTokens(meter, config.visionModel, data.usage);
      let parsed: { translation?: unknown };
      try {
        parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "");
      } catch {
        throw unexpected();
      }
      if (typeof parsed.translation !== "string") throw unexpected();
      return parsed.translation.trim().toLowerCase();
    },

    async generateImages({ word, hint }, meter) {
      const subject = hint ? `${word} (${hint})` : word;
      const res = await post("/images/generations", {
        model: config.imageModel,
        // Spec 7.3: a simple, colourful children's illustration, one object, white background, no text.
        prompt:
          `A simple, colourful illustration for young children showing: ${subject}. ` +
          "Exactly one object, centred, on a plain white background. No text, letters or numbers.",
        n: 2,
        size: "1024x1024",
        quality: config.imageQuality,
        output_format: "png",
      });
      const data = (await res.json()) as { data?: { b64_json?: string }[] };
      const images = (data.data ?? []).map((d) => d.b64_json).filter((b): b is string => typeof b === "string");
      meter.usd += images.length * IMAGE_PRICES[config.imageQuality];
      if (images.length === 0) throw unexpected();
      return images.map((b) => new Uint8Array(Buffer.from(b, "base64")));
    },

    async speak(text, meter) {
      meter.usd += SPEECH_COST;
      if (config.ttsMode === "speech") {
        const res = await post("/audio/speech", {
          model: config.ttsModel,
          voice: config.ttsVoice,
          input: text,
          instructions: SPEAK_INSTRUCTIONS,
          response_format: "mp3",
        });
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length === 0) throw unexpected();
        return bytes;
      }
      const res = await post("/chat/completions", {
        model: config.ttsModel,
        modalities: ["text", "audio"],
        audio: { voice: config.ttsVoice, format: "mp3" },
        messages: [
          {
            role: "system",
            content: `You are a text-to-speech engine. Read the user's text aloud exactly as written. ${SPEAK_INSTRUCTIONS}`,
          },
          { role: "user", content: text },
        ],
      });
      const data = (await res.json()) as { choices?: { message?: { audio?: { data?: string } } }[] };
      const b64 = data.choices?.[0]?.message?.audio?.data;
      if (!b64) throw unexpected();
      return new Uint8Array(Buffer.from(b64, "base64"));
    },
  };
}
