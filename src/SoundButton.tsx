import { Volume2, VolumeX } from "lucide-react";
import { useMusic } from "./music";

export function SoundButton({ unlock }: { unlock?: () => void }) {
  const [audible, setMusic] = useMusic();
  return (
    <button
      aria-label={audible ? "Mute" : "Enable sound"}
      onClick={() => {
        if (!audible) unlock?.();
        setMusic(!audible);
      }}
    >
      {audible ? <Volume2 /> : <VolumeX />}
    </button>
  );
}
