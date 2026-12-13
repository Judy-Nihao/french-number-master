import { CircleAlert, Volume2, X } from "lucide-react";
import { useEffect, useState } from "react";

export const SpeechFallbackToast = ({ noticeId, failed = false }: { noticeId: number; failed?: boolean }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(noticeId > 0);
    if (!noticeId) return;
    const timer = setTimeout(() => setVisible(false), 5000);
    return () => clearTimeout(timer);
  }, [noticeId]);

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="pointer-events-none fixed inset-x-4 top-4 z-40 mx-auto flex max-w-sm justify-center">
      {noticeId > 0 && visible && (
        <div className="speech-toast pointer-events-auto flex w-fit max-w-full items-center gap-3 rounded-field border-control border-app-border bg-app-shell p-3 text-sm text-app-dark shadow-elevation-panel">
          {failed ? <CircleAlert size={20} aria-hidden="true" className="shrink-0" /> : <Volume2 size={20} aria-hidden="true" className="shrink-0" />}
          <p className="min-w-0">{failed ? "Audio couldn’t play. Tap the audio button to try again." : "Using your device’s French voice."}</p>
          <button type="button" aria-label="Dismiss audio notice" onClick={() => setVisible(false)} className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-pill hover:bg-app-control-hover focus-visible:control-focus">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
