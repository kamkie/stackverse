import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import MessagesPage from "../pages/admin/MessagesPage.vue";
import { page, settle, stubFetch } from "./page-test-helpers";

enableAutoUnmount(afterEach);
afterEach(() => {
  vi.useRealTimers();
});

it("keeps a deleted message out of a late search result", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const message = {
    id: "00000000-0000-4000-8000-000000000001",
    key: "test.message",
    language: "en",
    text: "Delete me",
    createdAt: "2026-07-11T12:00:00Z",
  };
  let finishSearch!: (response: Response) => void;
  const search = new Promise<Response>((resolve) => {
    finishSearch = resolve;
  });
  let deleted = false;
  const requests = stubFetch((request) => {
    const url = new URL(request.url);
    if (request.method === "DELETE") {
      deleted = true;
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith("/bundle")) {
      return Response.json({ language: "en", messages: {} });
    }
    if (deleted) return Response.json(page([]));
    if (url.searchParams.has("q")) return search;
    return Response.json(page([message]));
  });
  const wrapper = mount(MessagesPage);
  await settle();
  await wrapper.get("input").setValue("test");
  await wrapper.get("tbody button.sv-button--danger").trigger("click");
  await vi.advanceTimersByTimeAsync(250);
  expect(requests.some((request) => new URL(request.url).searchParams.get("q") === "test")).toBe(
    true,
  );

  await wrapper.get("dialog form").trigger("submit");
  await settle();
  expect(deleted).toBe(true);
  finishSearch(Response.json(page([message])));
  await settle();

  expect(wrapper.find("tbody tr").exists()).toBe(false);
  expect(wrapper.find(".sv-empty").exists()).toBe(true);
});
