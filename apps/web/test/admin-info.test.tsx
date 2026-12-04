import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { ImageInfo, InfoButton } from "../src/admin/InfoButton.js";

describe("info bubble", () => {
  test("InfoButton opens on click, closes on Escape and on an outside click", async () => {
    render(
      <div>
        <p>outside</p>
        <InfoButton label="O obrazku">
          <p>Licencja CC0</p>
        </InfoButton>
      </div>,
    );
    const button = screen.getByRole("button", { name: "O obrazku" });
    expect(screen.queryByText("Licencja CC0")).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(screen.getByRole("dialog")).toHaveTextContent("Licencja CC0");
    expect(button).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(button);
    await userEvent.click(screen.getByText("outside"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(button);
    await userEvent.click(button);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("ImageInfo says when a found picture has no licence", () => {
    render(<ImageInfo source="upload" license={null} author={null} sourceUrl={null} />);
    expect(screen.getByText("brak (nie trafi do „Autorów ilustracji”)")).toBeInTheDocument();
  });

  test("ImageInfo names the source in Polish and links to it", () => {
    render(
      <ImageInfo
        source="openverse"
        license="CC BY 4.0"
        author="Ala"
        sourceUrl="https://example.org/cat"
        score={8}
        reason="Wyraźny kot."
      />,
    );
    expect(screen.getByText("Openverse")).toBeInTheDocument();
    expect(screen.getByText("CC BY 4.0")).toBeInTheDocument();
    expect(screen.getByText("Ala")).toBeInTheDocument();
    expect(screen.getByText("8/10 — Wyraźny kot.")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "źródło" });
    expect(link).toHaveAttribute("href", "https://example.org/cat");
    expect(link).toHaveAttribute("target", "_blank");
  });

  test("ImageInfo for an AI picture says so and has no licence line", () => {
    render(<ImageInfo source="generated" license={null} author={null} sourceUrl={null} />);
    expect(screen.getByText("wygenerowany przez AI")).toBeInTheDocument();
    expect(screen.queryByText("Licencja")).not.toBeInTheDocument();
  });
});
