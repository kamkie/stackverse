// Admin messages backoffice: destructive deletes are confirmed, writes give
// toast feedback, the language pickers are constrained selects, the toolbar
// searches by substring over key and text, and a zero-match filter shows an
// empty state instead of a header-only table.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { MOCK_USERS, setCurrentUser } from "../mocks/state";
import { server } from "./setup";
import { renderApp } from "./utils";

describe("admin messages page", () => {
  it("deletes only after confirmation, then shows a toast", async () => {
    setCurrentUser(MOCK_USERS.admin);
    const user = userEvent.setup();
    renderApp("/admin/messages");

    // The seed ships this key in both languages: two rows on the first page.
    const cells = await screen.findAllByText("error.account.blocked", {
      selector: ".sv-cell-mono",
    });
    expect(cells).toHaveLength(2);

    const row = cells[0]?.closest("tr");
    expect(row).not.toBeNull();
    await user.click(within(row as HTMLElement).getByRole("button", { name: "Delete" }));

    // Clicking Delete opens a confirmation instead of mutating directly.
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", {
        name: "Delete — error.account.blocked",
      }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Delete this message? This cannot be undone."),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("error.account.blocked", { selector: ".sv-cell-mono" }),
    ).toHaveLength(2);

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Message deleted.")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getAllByText("error.account.blocked", { selector: ".sv-cell-mono" }),
      ).toHaveLength(1),
    );
  });

  it("removes a deleted message when the first filtered read overlaps the delete", async () => {
    setCurrentUser(MOCK_USERS.admin);
    let firstFilteredStarted!: () => void;
    let releaseStale!: () => void;
    const filteredStarted = new Promise<void>((resolve) => {
      firstFilteredStarted = resolve;
    });
    const staleMayFinish = new Promise<void>((resolve) => {
      releaseStale = resolve;
    });
    const item = {
      id: "race-message",
      key: "race.key",
      language: "en",
      text: "old",
    };
    let filteredReads = 0;
    server.use(
      http.get("/api/v1/messages", async ({ request }) => {
        const filtered =
          new URL(request.url).searchParams.get("q") === "race.key";
        if (!filtered)
          return HttpResponse.json({
            items: [item],
            page: 0,
            totalPages: 1,
            totalElements: 1,
          });
        filteredReads += 1;
        if (filteredReads === 1) {
          firstFilteredStarted();
          await staleMayFinish;
          return HttpResponse.json({
            items: [item],
            page: 0,
            totalPages: 1,
            totalElements: 1,
          });
        }
        return HttpResponse.json({
          items: [],
          page: 0,
          totalPages: 0,
          totalElements: 0,
        });
      }),
      http.delete("/api/v1/messages/:id", async () => {
        await filteredStarted;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp("/admin/messages");
    try {
      const row = (
        await screen.findByText("race.key", { selector: ".sv-cell-mono" })
      ).closest("tr");
      expect(row).not.toBeNull();
      fireEvent.change(screen.getByLabelText("Search key and text..."), {
        target: { value: "race.key" },
      });
      await user.click(
        within(row as HTMLElement).getByRole("button", { name: "Delete" }),
      );
      const dialog = await screen.findByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: "Delete" }));
      await screen.findByText("Message deleted.");
      releaseStale();
      expect(
        await screen.findByText("No messages match the current filters."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("race.key", { selector: ".sv-cell-mono" }),
      ).not.toBeInTheDocument();
      expect(filteredReads).toBeGreaterThanOrEqual(2);
    } finally {
      releaseStale();
    }
  });

  it("shows a toast after creating a message and closes the dialog", async () => {
    setCurrentUser(MOCK_USERS.admin);
    const user = userEvent.setup();
    renderApp("/admin/messages");

    await user.click(await screen.findByRole("button", { name: "Add" }));
    await screen.findByRole("heading", { name: "Add message" });

    await user.type(screen.getByLabelText("Key"), "ui.test.created-by-test");
    await user.type(screen.getByLabelText("Text"), "Created by test");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Message created.")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Add message" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("offers the supported languages in a select instead of a free-text input", async () => {
    setCurrentUser(MOCK_USERS.admin);
    const user = userEvent.setup();
    renderApp("/admin/messages");

    await user.click(await screen.findByRole("button", { name: "Add" }));
    // Scoped to the dialog: the toolbar's language filter shares the name.
    const dialog = await screen.findByRole("dialog");
    const select = within(dialog).getByLabelText("Language");

    expect(select.tagName).toBe("SELECT");
    const options = within(select).getAllByRole("option") as HTMLOptionElement[];
    expect(options.map((option) => option.value)).toEqual(["en", "pl"]);
    expect(select).toHaveValue("en");
  });

  it("labels the language filter's match-all option", async () => {
    setCurrentUser(MOCK_USERS.admin);
    renderApp("/admin/messages");

    const option = (await screen.findByRole("option", {
      name: "All languages",
    })) as HTMLOptionElement;
    expect(option.value).toBe("");
    expect(option.selected).toBe(true);
  });

  it("shows an empty state instead of a header-only table when nothing matches", async () => {
    setCurrentUser(MOCK_USERS.admin);
    const user = userEvent.setup();
    renderApp("/admin/messages");

    const filter = await screen.findByLabelText("Search key and text...");
    await user.type(filter, "ui.no.such-key");

    expect(
      await screen.findByText("No messages match the current filters.", undefined, {
        timeout: 3000,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    // one click clears both filters and the table comes back
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(filter).toHaveValue("");
  });
});
