import { useCallback, useEffect, useRef, useState } from "react";

// Public asset URL only: no Supabase SDK or credentials are needed for playback.
export const NUMBER_AUDIO_BASE_URL =
  "https://jocvgblmasogslxohlem.supabase.co/storage/v1/object/public/number-audio/fr-FR/v1";

export const getNumberAudioUrl = (number: number) =>
  `${NUMBER_AUDIO_BASE_URL}/${number}.mp3`;

// Device fallback voice: an explicit preference order instead of the browser's list order.
const VOICE_PREFERENCE = ["Google", "Natural", "Female"];
const pickFrenchVoice = (voices: SpeechSynthesisVoice[]) => {
  const french = voices.filter((voice) => voice.lang.startsWith("fr"));
  for (const hint of VOICE_PREFERENCE) {
    const match = french.find((voice) => voice.name.includes(hint));
    if (match) return match;
  }
  return french[0];
};

type SpeakOptions = {
  rate?: number;
  resume?: boolean;
  // Listening needs real French audio: report instead of reading with another language.
  requireFrenchVoice?: boolean;
  onUnavailable?: () => void;
};

export const useFrenchSpeech = ({ onFallback }: { onFallback?: () => void } = {}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const activeRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const requestRef = useRef(0);
  const preparedRef = useRef<{ number: number; audio: HTMLAudioElement } | null>(null);

  const releasePrepared = useCallback(() => {
    const prepared = preparedRef.current;
    preparedRef.current = null;
    if (!prepared) return;
    prepared.audio.pause();
    prepared.audio.removeAttribute("src");
    prepared.audio.load();
  }, []);

  const cancel = useCallback(() => {
    requestRef.current += 1;
    cleanupRef.current?.();
    cleanupRef.current = null;
    activeRef.current = false;
    window.speechSynthesis?.cancel();
    setIsPlaying(false);
  }, []);

  const preload = useCallback((number: number | null) => {
    if (number !== null && Number.isSafeInteger(number) && number >= 0) {
      const prepared = preparedRef.current;
      if (prepared?.number === number && !prepared.audio.error) return prepared.audio;
      cancel();
      releasePrepared();
      const audio = new Audio();
      audio.preload = "auto";
      audio.src = getNumberAudioUrl(number);
      preparedRef.current = { number, audio };
      // Start loading silently; play() must remain inside the user's click handler.
      audio.load();
      return audio;
    }
    cancel();
    releasePrepared();
    return null;
  }, [cancel, releasePrepared]);

  useEffect(() => () => {
    cancel();
    releasePrepared();
  }, [cancel, releasePrepared]);

  const speak = (
    number: number,
    word: string,
    { rate = 1, resume = false, requireFrenchVoice = false, onUnavailable }: SpeakOptions = {},
  ) => {
    if (activeRef.current || !Number.isSafeInteger(number) || number < 0) return;
    cancel();
    const audio = preload(number);
    if (!audio) return;
    const request = requestRef.current;
    const isCurrent = () => request === requestRef.current;
    activeRef.current = true;
    setIsPlaying(true);

    const finish = () => {
      if (!isCurrent()) return;
      cleanupRef.current?.();
      cleanupRef.current = null;
      activeRef.current = false;
      setIsPlaying(false);
    };

    audio.playbackRate = rate;
    audio.preservesPitch = true;
    let loadTimer: ReturnType<typeof setTimeout>;
    let fallbackStarted = false;
    const disposeAudio = () => {
      clearTimeout(loadTimer);
      audio.onended = null;
      audio.onerror = null;
      audio.onplaying = null;
      audio.pause();
      // Keep the loaded source for replay; only release it when the target changes.
      audio.currentTime = 0;
    };
    cleanupRef.current = disposeAudio;

    const unavailable = () => {
      finish();
      onUnavailable?.();
    };

    const fallback = () => {
      if (!isCurrent() || fallbackStarted) return;
      fallbackStarted = true;
      disposeAudio();
      // Failed/timed-out loads must be retryable after a later upload or network recovery.
      releasePrepared();
      const synth = window.speechSynthesis;
      if (!synth) {
        if (requireFrenchVoice) unavailable();
        else finish();
        return;
      }
      // Retain the cancellation delay needed by some browser speech engines.
      const timer = setTimeout(() => {
        if (!isCurrent()) return;
        const utterance = new SpeechSynthesisUtterance(word);
        utterance.lang = "fr-FR";
        utterance.rate = rate;
        const voices = synth.getVoices();
        const preferredVoice = pickFrenchVoice(voices);
        // An empty list usually means voices have not loaded yet; the browser can still use fr-FR.
        if (!preferredVoice && voices.length > 0 && requireFrenchVoice) {
          unavailable();
          return;
        }
        if (preferredVoice) utterance.voice = preferredVoice;
        utterance.onend = finish;
        utterance.onerror = (event) => {
          // Cancelling (switching question or mode) is not a playback failure.
          const cancelled = event?.error === "interrupted" || event?.error === "canceled";
          if (requireFrenchVoice && !cancelled && isCurrent()) unavailable();
          else finish();
        };
        cleanupRef.current = () => {
          utterance.onend = null;
          utterance.onerror = null;
        };
        try {
          synth.speak(utterance);
          onFallback?.();
          if (resume && synth.paused) synth.resume();
        } catch {
          if (requireFrenchVoice) unavailable();
          else finish();
        }
      }, 50);
      cleanupRef.current = () => clearTimeout(timer);
    };

    audio.onended = finish;
    audio.onerror = fallback;
    audio.onplaying = () => clearTimeout(loadTimer);
    // Do not let an unavailable asset leave the pronunciation button waiting forever.
    loadTimer = setTimeout(fallback, 3000);
    try {
      void audio.play().catch((error: unknown) => {
        if (!isCurrent() || fallbackStarted) return;
        // A blocked user gesture should allow another tap, not start a second engine.
        if (error instanceof DOMException && error.name === "NotAllowedError") finish();
        else fallback();
      });
    } catch {
      fallback();
    }
  };

  return { isPlaying, speak, cancel, preload };
};
