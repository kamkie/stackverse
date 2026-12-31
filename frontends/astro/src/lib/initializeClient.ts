import { createSignal, onSettled } from "solid-js";
import { i18n, initialI18n, loadBundle } from "./i18n";
import { me, refreshSession, session } from "./session";

let initialization: Promise<void> | undefined;

export function useClientState() {
  // Another island may have finished loading before this one hydrates.
  // Match the static HTML on the first render of each island.
  const [hydrated, setHydrated] = createSignal(false);
  onSettled(() => {
    setHydrated(true);
    initialization ??= Promise.all([loadBundle(), refreshSession()]).then(() => undefined);
  });

  return {
    i18n: () => (hydrated() ? i18n() : initialI18n),
    session: () => (hydrated() ? session() : null),
    me: () => (hydrated() ? me() : undefined),
  };
}
