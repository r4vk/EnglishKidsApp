import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { StartScreen } from "../src/screens/StartScreen.js";
import { bundle } from "./words.js";

const start = (b = bundle()) => render(<StartScreen bundle={b} onStart={() => {}} onCredits={() => {}} />).container;

test("start screen shows 6 decorative stickers hidden from screen readers when there is no content", () => {
  const view = start();
  const stickers = view.querySelectorAll(".start-sticker img");
  expect(stickers).toHaveLength(6);
  for (const img of stickers) expect(img).toHaveAttribute("alt", "");
  expect(view.querySelector(".start-stickers")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
});

test("start screen footer links to https://r4vk.org in a new tab", () => {
  start();
  const link = screen.getByRole("link", { name: /r4vk\.org/ });
  expect(link).toHaveAttribute("href", "https://r4vk.org");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", expect.stringContaining("noreferrer"));
  expect(link).toHaveTextContent("English dla pierwszaków · r4vk.org");
});
