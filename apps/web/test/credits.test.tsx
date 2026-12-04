import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CreditsScreen } from "../src/screens/CreditsScreen.js";

afterEach(() => vi.unstubAllGlobals());

test("credits say how the voices and some pictures were made", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]", { headers: { "content-type": "application/json" } })),
  );
  render(<CreditsScreen onBack={() => {}} />);
  expect(
    await screen.findByText(
      "Wymowa słówek i polskie polecenia są generowane syntetycznie (model AI OpenAI lub syntezator espeak-ng). To nie są nagrania prawdziwych osób. Część ilustracji wygenerowano modelem AI (OpenAI).",
    ),
  ).toBeInTheDocument();
});

test("credits always include OpenMoji", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]", { headers: { "content-type": "application/json" } })),
  );
  render(<CreditsScreen onBack={() => {}} />);
  const openmoji = await screen.findByRole("link", { name: "OpenMoji" });
  expect(openmoji).toHaveAttribute("href", "https://openmoji.org");
  expect(openmoji.closest("p")).toHaveTextContent("CC BY-SA 4.0");
});
