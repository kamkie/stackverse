import assert from "node:assert/strict";
import { By, Key } from "selenium-webdriver";
import { test } from "node:test";
import {
  AdminMessagesPage,
  AdminReportsPage,
  App,
  BookmarksPage,
  FeedPage,
} from "./support/pages";
import {
  STACKVERSE_URL,
  createDriver,
  saveScreenshot,
  uid,
  type WebDriver,
  rowContaining,
  visibleElement,
  clickElement,
  waitForNoVisibleMatch,
  xpathLiteral,
} from "./support/webdriver";

const TEST_TIMEOUT_MS = 120_000;

await assertStackReachable();

async function assertStackReachable(): Promise<void> {
  try {
    const response = await fetch(`${STACKVERSE_URL}/`, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    throw new Error(
      `Stackverse is not reachable at ${STACKVERSE_URL}. Start a full stack before running ` +
        "testing/selenium-e2e, or set STACKVERSE_URL to the running gateway.",
      { cause: error },
    );
  }
}

test("login and logout use the real gateway and Keycloak session flow", { timeout: TEST_TIMEOUT_MS }, async () => {
  await withDriver("login-session", async (driver) => {
    const app = new App(driver);

    await app.open("/feed");
    await app.expectAnonymousHeader();
    await app.login("demo");
    await app.expectSignedIn("demo");
    await app.logout();
  });
});

test("bookmark CRUD works through the browser UI", { timeout: TEST_TIMEOUT_MS }, async () => {
  await withDriver("bookmark-crud", async (driver) => {
    const marker = uid();
    const app = new App(driver);
    const bookmarks = new BookmarksPage(driver);
    const createdTitle = `selenium create ${marker}`;
    const editedTitle = `selenium edited ${marker}`;

    await app.login("demo");
    await bookmarks.open();
    await bookmarks.addBookmark({
      url: `https://example.com/selenium/${marker}`,
      title: createdTitle,
      notes: `selenium notes ${marker}`,
      tags: `selenium-${marker}`,
      visibility: "private",
    });
    await bookmarks.editTitle(createdTitle, editedTitle);
    await bookmarks.deleteBookmark(editedTitle);
  });
});

test("public feed shows anonymous content and authenticated users can report it", { timeout: TEST_TIMEOUT_MS }, async () => {
  await withDriver("public-feed-report", async (driver) => {
    const marker = uid();
    const app = new App(driver);
    const bookmarks = new BookmarksPage(driver);
    const feed = new FeedPage(driver);
    const title = `selenium feed ${marker}`;

    await app.login("demo");
    await bookmarks.open();
    await bookmarks.addBookmark({
      url: `https://example.com/selenium/feed/${marker}`,
      title,
      visibility: "public",
    });
    await app.logout();

    await feed.open();
    await feed.expectBookmark(title);
    await feed.expectNoReportAction(title);

    await app.login("demo");
    await feed.open();
    await feed.reportBookmark(title, `selenium report ${marker}`);
  });
});

test("moderators can action an open report and hide the public bookmark", { timeout: TEST_TIMEOUT_MS }, async () => {
  await withDriver("moderator-report-resolution", async (driver) => {
    const marker = uid();
    const app = new App(driver);
    const bookmarks = new BookmarksPage(driver);
    const feed = new FeedPage(driver);
    const reports = new AdminReportsPage(driver);
    const title = `selenium moderated ${marker}`;
    const comment = `selenium moderation report ${marker}`;

    await app.login("demo");
    await bookmarks.open();
    await bookmarks.addBookmark({
      url: `https://example.com/selenium/moderation/${marker}`,
      title,
      visibility: "public",
    });
    await feed.open();
    await feed.reportBookmark(title, comment);
    await app.logout();

    await app.login("moderator");
    await reports.open();
    await reports.actionReport(comment);
    await feed.open();
    await feed.expectBookmarkAbsent(title);
  });
});

test("diagnostic: separate mouse and keyboard report actions", { timeout: 240_000 }, async () => {
  await withDriver("moderation-input-diagnostic", async (driver) => {
    const marker = uid();
    const app = new App(driver);
    const bookmarks = new BookmarksPage(driver);
    const feed = new FeedPage(driver);
    const reports = new AdminReportsPage(driver);
    const cases = ["control", "mouse", "keyboard"].map((mode) => ({
      mode,
      title: `selenium diagnostic ${mode} ${marker}`,
      comment: `selenium diagnostic report ${mode} ${marker}`,
    }));
    const failures: string[] = [];
    await app.login("demo");
    for (const item of cases) {
      await bookmarks.open();
      if (item.mode === "control") {
        const before = await driver.executeScript(`
          window.__svPositiveEvents = [];
          for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
            document.addEventListener(type, (event) => window.__svPositiveEvents.push({type, target:event.target?.outerHTML?.slice(0,400), trusted:event.isTrusted}), true);
          }
          return {url:location.href, timeOrigin:performance.timeOrigin, hasFocus:document.hasFocus(), visibilityState:document.visibilityState, active:document.activeElement?.outerHTML?.slice(0,400)};
        `);
        console.log("DIAG_POSITIVE_BEFORE", JSON.stringify(before));
      }
      await bookmarks.addBookmark({ url: `https://example.com/selenium/diagnostic/${item.mode}/${marker}`, title: item.title, visibility: "public" });
      if (item.mode === "control") {
        const after = await driver.executeScript(`return {url:location.href, timeOrigin:performance.timeOrigin, hasFocus:document.hasFocus(), visibilityState:document.visibilityState, active:document.activeElement?.outerHTML?.slice(0,400), events:window.__svPositiveEvents}`);
        console.log("DIAG_POSITIVE_AFTER", JSON.stringify(after));
      }
      await feed.open();
      await feed.reportBookmark(item.title, item.comment);
    }
    await app.logout();
    await app.login("moderator");
    for (const item of cases) {
      await reports.open();
      const row = await rowContaining(driver, item.comment);
      const label = item.mode === "control" ? "Dismiss" : "Action";
      const button = await visibleElement(driver, row, By.xpath(`.//button[normalize-space(.)=${xpathLiteral(label)}]`));
      await driver.executeScript(`
        window.__svEvents = [];
        for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "keydown", "keyup"]) {
          document.addEventListener(type, (event) => window.__svEvents.push({type, target: event.target?.outerHTML?.slice(0, 400), key: event.key, trusted: event.isTrusted}), true);
        }
      `);
      if (item.mode === "keyboard") {
        let focused = false;
        for (let n = 0; n < 100; n++) {
          if (await driver.executeScript("return document.activeElement === arguments[0]", button)) { focused = true; break; }
          await driver.actions().sendKeys(Key.TAB).perform();
        }
        console.log("DIAG_KEYBOARD_FOCUS", JSON.stringify({focused}));
        if (!focused) { failures.push("keyboard: could not focus target by Tab"); continue; }
      }
      const snapshot = async () => driver.executeScript(`
        return { url: location.href, timeOrigin: performance.timeOrigin, hasFocus:document.hasFocus(), visibilityState:document.visibilityState,
          active: document.activeElement?.outerHTML?.slice(0, 400), events: window.__svEvents,
          resources: performance.getEntriesByType("resource").filter((e) => e.name.includes("/api/v1/admin/reports")).map((e) => ({url:e.name,status:e.responseStatus,type:e.initiatorType})) };
      `);
      console.log("DIAG_BEFORE", item.mode, JSON.stringify(await snapshot()));
      if (item.mode === "keyboard") await driver.actions().sendKeys(Key.ENTER).perform();
      else await clickElement(driver, button);
      console.log("DIAG_IMMEDIATE", item.mode, JSON.stringify(await snapshot()));
      try {
        await waitForNoVisibleMatch(driver, By.xpath(`//tr[contains(normalize-space(.), ${xpathLiteral(item.comment)})]`));
        console.log("DIAG_OPEN_REMOVED", item.mode, true);
      } catch (error) {
        failures.push(`${item.mode}: report remained in Open: ${String(error)}`);
        console.log("DIAG_OPEN_REMOVED", item.mode, false);
      }
      console.log("DIAG_AFTER_WAIT", item.mode, JSON.stringify(await snapshot()));
      if (item.mode !== "control") {
        await feed.open();
        try { await feed.expectBookmarkAbsent(item.title); console.log("DIAG_HIDDEN", item.mode, true); }
        catch (error) { failures.push(`${item.mode}: bookmark still visible: ${String(error)}`); console.log("DIAG_HIDDEN", item.mode, false); }
      }
    }
    assert.deepEqual(failures, [], failures.join("; "));
  });
});

test("admins can manage runtime messages", { timeout: TEST_TIMEOUT_MS }, async () => {
  await withDriver("admin-message-management", async (driver) => {
    const marker = uid();
    const app = new App(driver);
    const messages = new AdminMessagesPage(driver);
    const key = `selenium.msg-${marker}`;

    await app.login("admin");
    await messages.open();
    await messages.createMessage(key, `selenium message ${marker}`);
    await messages.editMessage(key, `selenium message edited ${marker}`);
    await messages.deleteMessage(key);
  });
});

async function withDriver(
  name: string,
  run: (driver: WebDriver) => Promise<void>,
): Promise<void> {
  const driver = await createDriver();
  try {
    await run(driver);
  } catch (error) {
    await saveScreenshot(driver, name);
    throw error;
  } finally {
    await driver.quit();
  }
}
