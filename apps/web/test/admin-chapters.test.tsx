import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import AdminApp from "../src/admin/AdminApp.js";
import { AdminApiError } from "../src/admin/api.js";
import { ChaptersPage } from "../src/admin/ChaptersPage.js";
import { publishBlocker } from "../src/admin/publish.js";
import { fakeApi, summary } from "./admin-fakes.js";

afterEach(() => vi.restoreAllMocks());

const chapters = [
  summary({ id: 1, number: 1, title: "Animals", status: "published", wordCount: 5, visibleCount: 4 }),
  summary({ id: 2, number: 2, title: "Fruit", status: "draft", wordCount: 1, visibleCount: 1 }),
  summary({ id: 3, number: 3, title: "Toys", status: "hidden", wordCount: 2, visibleCount: 2 }),
];
const row = (title: string) => screen.getByText(new RegExp(title)).closest("li") as HTMLElement;

describe("admin app", () => {
  test("shows a DEV bar in dev", async () => {
    window.history.replaceState(null, "", "/admin");
    render(<AdminApp api={fakeApi()} />);
    expect(await screen.findByText(/DEV/)).toBeInTheDocument();
  });

  test("no DEV bar in prod", async () => {
    window.history.replaceState(null, "", "/admin");
    const api = fakeApi({ me: vi.fn(async () => ({ email: "a@b.c", env: "prod" as const })) });
    render(<AdminApp api={api} />);
    expect(await screen.findByText("a@b.c")).toBeInTheDocument();
    expect(screen.queryByText(/DEV/)).not.toBeInTheDocument();
  });

  test("says when the account has no access", async () => {
    window.history.replaceState(null, "", "/admin");
    const api = fakeApi({ me: vi.fn(async () => Promise.reject(new AdminApiError(403, "forbidden"))) });
    render(<AdminApp api={api} />);
    expect(await screen.findByText("To konto nie ma dostępu do panelu.")).toBeInTheDocument();
  });

  test("opens a chapter and goes back with the browser", async () => {
    window.history.replaceState(null, "", "/admin");
    const api = fakeApi({ chapters: vi.fn(async () => chapters) });
    render(<AdminApp api={api} />);
    await userEvent.click(await screen.findByRole("link", { name: /Animals/ }));
    expect(window.location.pathname).toBe("/admin/chapters/1");
    expect(api.chapter).toHaveBeenCalledWith(1);
    window.history.back();
    expect(await screen.findByRole("link", { name: /Fruit/ })).toBeInTheDocument();
  });
});

describe("chapters page", () => {
  const setup = (over: Parameters<typeof fakeApi>[0] = {}) => {
    const api = fakeApi({ chapters: vi.fn(async () => chapters), ...over });
    const onOpen = vi.fn();
    render(<ChaptersPage api={api} onOpen={onOpen} />);
    return { api, onOpen };
  };

  test("lists chapters with status and counts", async () => {
    setup();
    await screen.findByText(/Animals/);
    expect(within(row("Animals")).getByText("opublikowany")).toBeInTheDocument();
    expect(within(row("Animals")).getByText("4 z 5 słówek widocznych")).toBeInTheDocument();
    expect(within(row("Fruit")).getByText("szkic")).toBeInTheDocument();
    expect(within(row("Toys")).getByText("ukryty")).toBeInTheDocument();
  });

  // After text edits a published chapter can drop below 2 visible words and vanish for children.
  test("warns when a published chapter is not visible to children", async () => {
    const list = [
      ...chapters,
      summary({ id: 4, number: 4, title: "Colors", status: "published", wordCount: 3, visibleCount: 1 }),
    ];
    setup({ chapters: vi.fn(async () => list) });
    await screen.findByText(/Colors/);
    expect(
      within(row("Colors")).getByText("Dzieci go nie widzą: potrzeba co najmniej 2 zatwierdzonych słówek."),
    ).toBeInTheDocument();
    expect(within(row("Animals")).queryByText(/Dzieci go nie widzą/)).not.toBeInTheDocument();
    expect(within(row("Fruit")).queryByText(/Dzieci go nie widzą/)).not.toBeInTheDocument();
  });

  test("creates a chapter and opens it", async () => {
    const { api, onOpen } = setup({ createChapter: vi.fn(async () => summary({ id: 9, number: 4, title: "Colors" })) });
    await screen.findByText(/Animals/);
    const number = screen.getByLabelText("Numer");
    expect(number).toHaveValue(4); // next free number
    await userEvent.type(screen.getByLabelText("Tytuł"), "Colors");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj rozdział" }));
    expect(api.createChapter).toHaveBeenCalledWith({ number: 4, title: "Colors" });
    expect(onOpen).toHaveBeenCalledWith(9);
  });

  test("shows the number_taken error in Polish", async () => {
    setup({ createChapter: vi.fn(async () => Promise.reject(new AdminApiError(409, "number_taken"))) });
    await screen.findByText(/Animals/);
    await userEvent.type(screen.getByLabelText("Tytuł"), "X");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj rozdział" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Rozdział o tym numerze już istnieje.");
  });

  test("publish is disabled below two visible words", async () => {
    setup();
    await screen.findByText(/Fruit/);
    expect(within(row("Fruit")).getByRole("button", { name: "Opublikuj" })).toBeDisabled();
    expect(within(row("Toys")).getByRole("button", { name: "Opublikuj" })).toBeEnabled();
    expect(within(row("Animals")).queryByRole("button", { name: "Opublikuj" })).not.toBeInTheDocument();
  });

  test("hide and publish call the api", async () => {
    const { api } = setup();
    await screen.findByText(/Animals/);
    await userEvent.click(within(row("Animals")).getByRole("button", { name: "Ukryj" }));
    expect(api.setChapterStatus).toHaveBeenCalledWith(1, "hidden");
    await userEvent.click(within(row("Toys")).getByRole("button", { name: "Opublikuj" }));
    expect(api.setChapterStatus).toHaveBeenCalledWith(3, "published");
    expect(api.chapters).toHaveBeenCalledTimes(3); // reloaded after each change
  });

  test("deletes only after confirmation", async () => {
    const { api } = setup();
    await screen.findByText(/Fruit/);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await userEvent.click(within(row("Fruit")).getByRole("button", { name: "Usuń" }));
    expect(api.deleteChapter).not.toHaveBeenCalled();
    await userEvent.click(within(row("Fruit")).getByRole("button", { name: "Usuń" }));
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Fruit"));
    expect(api.deleteChapter).toHaveBeenCalledWith(2);
  });
});

test("publishBlocker texts for 0, 1, 2", () => {
  expect(publishBlocker(0)).toBe("Brakuje jeszcze 2 zatwierdzonych słówek (są 0 z 2).");
  expect(publishBlocker(1)).toBe("Brakuje jeszcze 1 zatwierdzonego słówka (jest 1 z 2).");
  expect(publishBlocker(2)).toBeNull();
  expect(publishBlocker(7)).toBeNull();
});

test("the chapter list shows the publish blocker as text next to a disabled button", async () => {
  const list = [summary({ id: 5, number: 5, title: "School", status: "draft", wordCount: 1, visibleCount: 1 })];
  render(<ChaptersPage api={fakeApi({ chapters: vi.fn(async () => list) })} onOpen={vi.fn()} />);
  const r = (await screen.findByText(/School/)).closest("li") as HTMLElement;
  expect(within(r).getByRole("button", { name: "Opublikuj" })).toBeDisabled();
  expect(within(r).getByText("Brakuje jeszcze 1 zatwierdzonego słówka (jest 1 z 2).")).toBeInTheDocument();
});
