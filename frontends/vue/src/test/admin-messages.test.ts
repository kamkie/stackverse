import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import MessagesPage from "../pages/admin/MessagesPage.vue";
import { page, settle, stubFetch } from "./page-test-helpers";

enableAutoUnmount(afterEach);
afterEach(() => {
  vi.useRealTimers();
});

const message = {
  id: "00000000-0000-4000-8000-000000000001",
  key: "test.message",
  language: "en",
  text: "Original text",
  createdAt: "2026-07-11T12:00:00Z",
};

it.each(["DELETE", "PUT"])("ignores a stale search after %s", async (method) => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const edited = { ...message, text: "Edited text" };
  let finishSearch!: (response: Response) => void;
  const search = new Promise<Response>((resolve) => {
    finishSearch = resolve;
  });
  let written = false;
  const requests = stubFetch((request) => {
    const url = new URL(request.url);
    if (request.method === method) {
      written = true;
      return method === "DELETE" ? new Response(null, { status: 204 }) : Response.json(edited);
    }
    if (url.pathname.endsWith("/bundle")) {
      return Response.json({ language: "en", messages: {} });
    }
    if (written) return Response.json(page(method === "DELETE" ? [] : [edited]));
    if (url.searchParams.has("q")) return search;
    return Response.json(page([message]));
  });
  const wrapper = mount(MessagesPage);
  await settle();
  await wrapper.get("input").setValue("test");
  if (method === "DELETE") {
    await wrapper.get("tbody button.sv-button--danger").trigger("click");
  } else {
    await wrapper.get("tbody button.sv-button--ghost").trigger("click");
    await wrapper.get("dialog textarea").setValue(edited.text);
  }
  await vi.advanceTimersByTimeAsync(250);
  expect(requests.some((request) => new URL(request.url).searchParams.get("q") === "test")).toBe(
    true,
  );

  await wrapper.get("dialog form").trigger("submit");
  await settle();
  expect(written).toBe(true);
  finishSearch(Response.json(page([message])));
  await settle();

  expect(wrapper.text()).not.toContain(message.text);
  if (method === "DELETE") expect(wrapper.find(".sv-empty").exists()).toBe(true);
  else expect(wrapper.get("tbody").text()).toContain(edited.text);
});

it("loads page zero once when filtering from a later page", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const requests = stubFetch(() => Response.json(page([message], 2)));
  const wrapper = mount(MessagesPage);
  await settle();
  await wrapper.get('button[aria-label="next"]').trigger("click");
  await settle();
  expect(wrapper.get(".sv-pagination").text()).toContain("2 / 2");
  await wrapper.get("input").setValue("test");
  await vi.advanceTimersByTimeAsync(250);
  await settle();

  const searches = requests.map((r) => new URL(r.url).searchParams).filter((p) => p.has("q"));
  expect(searches.map((p) => p.get("page"))).toEqual(["0"]);
  expect(wrapper.get(".sv-pagination").text()).toContain("1 / 2");
});
