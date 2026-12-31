import { render } from "@solidjs/testing-library";
import { expect, it, vi } from "vitest";
import { jsonResponse } from "../test/fixtures";
import { useClientState } from "./initializeClient";

it("starts a late island with static defaults and reuses the loaded client state", async () => {
  const fetchMock = vi.fn(async (url: URL) => {
    switch (url.pathname) {
      case "/auth/session":
        return jsonResponse({ authenticated: true, username: "demo" });
      case "/api/v1/me":
        return jsonResponse({ username: "demo", roles: ["admin"] });
      case "/api/v1/messages/bundle":
        return jsonResponse({ language: "pl", messages: {} });
      default:
        throw new Error(`Unexpected request: ${url}`);
    }
  });
  vi.stubGlobal("fetch", fetchMock);

  function Island(props: { record: (value: string) => void }) {
    const { i18n, session, me } = useClientState();
    const label = () => {
      const current = session();
      const value = [
        i18n().resolvedLanguage,
        current?.authenticated ? current.username : "",
        me()?.roles[0],
      ].join("/");
      props.record(value);
      return value;
    };
    return <span>{label()}</span>;
  }

  const first = render(() => <Island record={vi.fn()} />);
  await first.findByText("pl/demo/admin");
  first.unmount();

  const record = vi.fn();
  const late = render(() => <Island record={record} />);
  expect(record).toHaveBeenNthCalledWith(1, "en//");
  await late.findByText("pl/demo/admin");
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
