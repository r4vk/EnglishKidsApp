import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { AdminApiError } from "../src/admin/api.js";
import { WordTable } from "../src/admin/WordTable.js";
import { fakeApi } from "./admin-fakes.js";

const polish = () => screen.getAllByRole("textbox", { name: /^polski, wiersz/ });
const english = () => screen.getAllByRole("textbox", { name: /^angielski, wiersz/ });

function setup(over: Parameters<typeof fakeApi>[0] = {}, startOpen = true) {
  const api = fakeApi(over);
  const onSaved = vi.fn();
  const view = render(<WordTable api={api} chapterId={4} startOpen={startOpen} onSaved={onSaved} />);
  return { api, onSaved, view };
}

describe("word table", () => {
  test("starts with 5 empty rows; Enter in the last row adds one and focuses it", async () => {
    setup();
    expect(polish()).toHaveLength(5);
    await userEvent.type(polish()[4]!, "kot{Enter}");
    expect(polish()).toHaveLength(6);
    expect(polish()[5]).toHaveFocus();
  });

  test("Enter in a middle row moves to the next row", async () => {
    setup();
    await userEvent.type(english()[1]!, "dog{Enter}");
    expect(english()[2]).toHaveFocus();
    expect(polish()).toHaveLength(5);
  });

  test("save sends only filled rows, folds and clears the table and calls onSaved", async () => {
    const { api, onSaved } = setup();
    await userEvent.type(polish()[0]!, "piórnik");
    await userEvent.type(english()[2]!, "ruler");
    await userEvent.type(polish()[3]!, "nożyczki");
    await userEvent.type(english()[3]!, "scissors");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz listę (3)" }));
    expect(api.addWords).toHaveBeenCalledWith(4, [
      { pl: "piórnik" },
      { en: "ruler" },
      { pl: "nożyczki", en: "scissors" },
    ]);
    expect(onSaved).toHaveBeenCalled();
    // Saved: the table folds away so the review takes the stage; opened again it is empty.
    await userEvent.click(await screen.findByRole("button", { name: "+ Dodaj słówka" }));
    expect(polish().every((i) => (i as HTMLInputElement).value === "")).toBe(true);
  });

  test("save button counts filled rows and is disabled at 0", async () => {
    setup();
    expect(screen.getByRole("button", { name: "Zapisz listę (0)" })).toBeDisabled();
    await userEvent.type(polish()[0]!, "kot");
    expect(screen.getByRole("button", { name: "Zapisz listę (1)" })).toBeEnabled();
  });

  test("pasting several lines fills rows", async () => {
    setup();
    fireEvent.paste(polish()[0]!, { clipboardData: { getData: () => "kot\tcat\npies\tdog\n" } });
    expect((polish()[1] as HTMLInputElement).value).toBe("pies");
    expect((english()[1] as HTMLInputElement).value).toBe("dog");
    expect(screen.getByRole("button", { name: "Zapisz listę (2)" })).toBeInTheDocument();
  });

  test("more than 100 rows shows a message and does not send", async () => {
    const { api } = setup();
    const many = Array.from({ length: 101 }, (_, i) => `słowo${i}`).join("\n");
    fireEvent.paste(polish()[0]!, { clipboardData: { getData: () => many } });
    expect(screen.getByRole("button", { name: "Zapisz listę (101)" })).toBeDisabled();
    expect(screen.getByText("Naraz można zapisać najwyżej 100 słówek.")).toBeInTheDocument();
    expect(api.addWords).not.toHaveBeenCalled();
  });

  test("a server error keeps the rows", async () => {
    setup({ addWords: vi.fn(async () => Promise.reject(new AdminApiError(500, "error"))) });
    await userEvent.type(polish()[0]!, "kot");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz listę (1)" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect((polish()[0] as HTMLInputElement).value).toBe("kot");
  });

  test("typed rows survive a chapter refresh", async () => {
    const { api, onSaved, view } = setup();
    await userEvent.type(polish()[0]!, "kot");
    view.rerender(<WordTable api={api} chapterId={4} startOpen={false} onSaved={onSaved} />);
    expect((polish()[0] as HTMLInputElement).value).toBe("kot");
  });

  test('collapsed to "+ Dodaj słówka" when startOpen is false', async () => {
    setup({}, false);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "+ Dodaj słówka" }));
    expect(polish()).toHaveLength(5);
  });
});
