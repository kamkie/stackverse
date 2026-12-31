import { createSignal, For, onSettled, Show } from "solid-js";
import BookmarkCard from "../BookmarkCard";
import ReportDialog from "../ReportDialog";
import { loadBookmarkCursor } from "../../lib/bookmarkCursor";
import { i18n, m } from "../../lib/i18n";
import { isReported } from "../../lib/reportedStore";
import { session } from "../../lib/session";
import type { Bookmark } from "../../lib/types";
import { useIsland } from "../../lib/island";
import ToastRegion from "../ToastRegion";

interface Props {
  toast: (message: string, tone?: "success" | "danger") => void;
}

export function PublicBookmarkFeedContent(props: Props) {
  const [bookmarks, setBookmarks] = createSignal<Bookmark[]>([]);
  const [nextCursor, setNextCursor] = createSignal<string | undefined>(
    undefined,
  );
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<Error | null>(null);
  const [q, setQ] = createSignal("");
  const [reporting, setReporting] = createSignal<Bookmark | null>(null);
  let loadRequest = 0;

  async function load(reset = true) {
    const request = ++loadRequest;
    setLoading(true);
    setError(null);
    try {
      const loaded = await loadBookmarkCursor({
        reset,
        current: bookmarks(),
        nextCursor: nextCursor(),
        params: {
          visibility: "public",
          q: q(),
        },
      });
      if (request !== loadRequest) return;
      setBookmarks(loaded.bookmarks);
      setNextCursor(loaded.nextCursor);
    } catch (caught) {
      if (request === loadRequest) {
        setError(caught instanceof Error ? caught : new Error(String(caught)));
      }
    } finally {
      if (request === loadRequest) setLoading(false);
    }
  }

  onSettled(() => {
    void load();
  });

  return (
    <>
      <div class="sv-toolbar">
        <input
          type="search"
          class="sv-input"
          placeholder={m(i18n(), "ui.bookmarks.search.placeholder")}
          value={q()}
          onInput={(event) => setQ(event.currentTarget.value)}
          onChange={() => load()}
        />
      </div>

      {loading() && bookmarks().length === 0 ? (
        <div class="sv-loading">
          <span class="sv-spinner" />
        </div>
      ) : error() ? (
        <div class="sv-alert sv-alert--danger" role="alert">
          {error()?.message}
        </div>
      ) : bookmarks().length === 0 ? (
        <div class="sv-empty">
          {m(i18n(), q() ? "ui.bookmarks.no-matches" : "ui.bookmarks.empty")}
        </div>
      ) : (
        <>
          <ul class="sv-card-list">
            <For each={bookmarks()}>
              {(bookmark) => (
                <BookmarkCard
                  bookmark={bookmark}
                  mode="feed"
                  reported={isReported(bookmark.id)}
                  onReport={
                    session()?.authenticated
                      ? (item) => setReporting(item)
                      : undefined
                  }
                />
              )}
            </For>
          </ul>
          <Show when={nextCursor()}>
            <div class="sv-load-more">
              <button
                type="button"
                class="sv-button"
                disabled={loading()}
                onClick={() => load(false)}
              >
                {m(i18n(), "ui.action.load-more")}
              </button>
            </div>
          </Show>
        </>
      )}
      <Show when={reporting()}>
        {(bookmark) => (
          <ReportDialog
            bookmark={bookmark()}
            toast={props.toast}
            onDone={() => load()}
            onClose={() => setReporting(null)}
          />
        )}
      </Show>
    </>
  );
}

export default function PublicBookmarkFeed() {
  const island = useIsland();

  return (
    <Show
      when={island.ready()}
      fallback={
        <div class="sv-loading">
          <span class="sv-spinner" />
        </div>
      }
    >
      <PublicBookmarkFeedContent toast={island.toast} />
      <ToastRegion toasts={island.toasts()} />
    </Show>
  );
}
