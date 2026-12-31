import { useClientState } from "../lib/initializeClient";
import { m } from "../lib/i18n";

interface Props {
  message: string;
  fallback: string;
}

export default function LocalizedText(props: Props) {
  const { i18n } = useClientState();
  return <>{i18n().ready ? m(i18n(), props.message) : props.fallback}</>;
}
