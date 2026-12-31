import { render, screen } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { expect, it, vi } from "vitest";
import { BOOKMARK_TAG_SELECTED } from "../../lib/events";
import { bookmark, jsonResponse, readyI18n } from "../../test/fixtures";
import { BookmarkCollectionContent } from "./BookmarkCollection";

it("loads the selected tag and removes the sidebar listener on unmount", async () => {
  readyI18n();
  const tags: (string | null)[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    const tag = url.searchParams.get("tag");
    tags.push(tag);
    return jsonResponse({ items: [bookmark({ title: tag ?? "All bookmarks" })] });
  });
  const { unmount } = render(() => <BookmarkCollectionContent toast={vi.fn()} />);
  await screen.findByText("All bookmarks");

  const select = (detail: string) =>
    window.dispatchEvent(new CustomEvent(BOOKMARK_TAG_SELECTED, { detail }));
  select("docs");
  await screen.findByText("docs");
  select("");
  await screen.findByText("All bookmarks");
  unmount();
  select("ignored");
  flush();
  expect(tags).toEqual([null, "docs", null]);
});
