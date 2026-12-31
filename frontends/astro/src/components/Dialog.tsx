import type { JSX } from "@solidjs/web";
import { onSettled } from "solid-js";

interface Props {
  title: string;
  ctx?: string;
  onClose: () => void;
  children: JSX.Element;
}

export default function Dialog(props: Props) {
  let dialog!: HTMLDialogElement;

  onSettled(() => {
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  });

  return (
    <dialog
      ref={(element) => {
        dialog = element;
      }}
      class="sv-dialog"
      data-ctx={props.ctx}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
      onClose={() => props.onClose()}
    >
      <h2 class="sv-dialog-title">{props.title}</h2>
      {props.children}
    </dialog>
  );
}
