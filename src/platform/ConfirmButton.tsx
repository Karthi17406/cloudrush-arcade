import { useId, useRef, type ButtonHTMLAttributes } from "react";
import { createPortal } from "react-dom";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  question: string;
  action: string;
  askReason?: boolean;
  onConfirm: (reason: string) => void;
};

// Keep dialogs outside the game's clipping, transforms and any enclosing form.
export function ConfirmButton({
  question,
  action,
  askReason,
  onConfirm,
  ...button
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  return (
    <>
      <button
        {...button}
        type="button"
        onClick={() => dialog.current?.showModal()}
      />
      {createPortal(
        <dialog
          className="glass-dialog"
          ref={dialog}
          aria-labelledby={label}
          // Portal events still bubble to the enclosing My Events disclosure.
          onToggle={(event) => event.stopPropagation()}
          onClose={(event) => {
            const modal = event.currentTarget;
            const value = modal.querySelector("input")?.value ?? "";
            const accepted = modal.returnValue === "ok";
            modal.returnValue = "";
            modal.querySelector("form")?.reset();
            if (accepted) onConfirm(value);
          }}
        >
          <form method="dialog">
            <p id={label}>{question}</p>
            {askReason && (
              <input aria-labelledby={label} required pattern=".*\S.*" />
            )}
            <div>
              <button type="button" onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button value="ok">{action}</button>
            </div>
          </form>
        </dialog>,
        document.body,
      )}
    </>
  );
}
