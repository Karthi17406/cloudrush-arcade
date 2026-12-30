import { createContext, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export const FromSolo = createContext(false);
export function SoloReturn({
  enabled,
  children,
  leave,
  inline,
}: {
  enabled: boolean;
  children: ReactNode;
  leave?: () => void;
  inline?: boolean;
}) {
  return (
    <FromSolo.Provider value={enabled}>
      {enabled && !inline && (
        <button
          className="solo-return"
          onClick={() => {
            leave?.();
            location.hash = "solo";
          }}
        >
          <ArrowLeft size={18} /> Back Home
        </button>
      )}
      {children}
    </FromSolo.Provider>
  );
}
