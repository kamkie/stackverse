import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import { MOCK_USERS, setCurrentUser } from "../mocks/state";
import { server } from "./setup";
import { renderApp } from "./utils";

function holdRefresh() {
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const refreshing = new Promise<void>((resolve) => {
    started = resolve;
  });
  const items = [
    { id: "a", key: "race.a", language: "en", text: "A" },
    { id: "b", key: "race.b", language: "en", text: "B" },
  ];
  let wrote = false;
  server.use(
    http.get("/api/v1/messages", async () => {
      if (wrote) {
        started();
        await gate;
      }
      const result = wrote ? items.filter((item) => item.id !== "a") : items;
      return HttpResponse.json({
        items: result,
        page: 0,
        totalPages: 1,
        totalElements: result.length,
      });
    }),
    http.delete("/api/v1/messages/:id", () => {
      wrote = true;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("/api/v1/messages", () => {
      wrote = true;
      return HttpResponse.json(
        { id: "created", key: "race.new", language: "en", text: "new" },
        { status: 201 },
      );
    }),
  );
  return { refreshing, release };
}

async function openDelete(
  user: ReturnType<typeof userEvent.setup>,
  key: string,
) {
  const cell = await screen.findByText(key, { selector: ".sv-cell-mono" });
  const row = cell.closest("tr");
  if (!row) throw new Error(`Missing row for ${key}`);
  await user.click(within(row).getByRole("button", { name: "Delete" }));
  return screen.findByRole("dialog");
}

it("closes the delete dialog and confirms success before the refetch finishes", async () => {
  setCurrentUser(MOCK_USERS.admin);
  const pending = holdRefresh();
  const user = userEvent.setup();
  renderApp("/admin/messages");
  try {
    const dialog = await openDelete(user, "race.a");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await pending.refreshing;
    expect(await screen.findByText("Message deleted.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => {
      pending.release();
    });
    await waitFor(() =>
      expect(
        screen.queryByText("race.a", { selector: ".sv-cell-mono" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByText("race.b", { selector: ".sv-cell-mono" }),
    ).toBeInTheDocument();
  } finally {
    pending.release();
  }
});

it("does not close a later delete dialog when the earlier refetch finishes", async () => {
  setCurrentUser(MOCK_USERS.admin);
  const pending = holdRefresh();
  const user = userEvent.setup();
  renderApp("/admin/messages");
  try {
    const first = await openDelete(user, "race.a");
    await user.click(within(first).getByRole("button", { name: "Delete" }));
    await pending.refreshing;
    const stillOpen = screen.queryByRole("dialog");
    if (stillOpen)
      await user.click(
        within(stillOpen).getByRole("button", { name: "Cancel" }),
      );
    const second = await openDelete(user, "race.b");
    expect(
      within(second).getByRole("heading", { name: "Delete — race.b" }),
    ).toBeInTheDocument();
    await act(async () => {
      pending.release();
    });
    await waitFor(() =>
      expect(
        screen.queryByText("race.a", { selector: ".sv-cell-mono" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole("heading", { name: "Delete — race.b" }),
    ).toBeInTheDocument();
  } finally {
    pending.release();
  }
});

it("reports a successful create even if its dialog is cancelled while refetching", async () => {
  setCurrentUser(MOCK_USERS.admin);
  const pending = holdRefresh();
  const user = userEvent.setup();
  renderApp("/admin/messages");
  try {
    await user.click(await screen.findByRole("button", { name: "Add" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Key"), "race.new");
    await user.type(within(dialog).getByLabelText("Text"), "new");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await pending.refreshing;
    const stillOpen = screen.queryByRole("dialog");
    if (stillOpen)
      await user.click(
        within(stillOpen).getByRole("button", { name: "Cancel" }),
      );
    expect(await screen.findByText("Message created.")).toBeInTheDocument();
    pending.release();
  } finally {
    pending.release();
  }
});
