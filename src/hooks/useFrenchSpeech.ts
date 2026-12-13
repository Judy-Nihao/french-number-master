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

// All playback deadlines live here; virtual-time tests exercise every boundary.
export const SPEECH_DEADLINES = {
  recordingStart: 3000,
  deviceStart: 5000,
  recordingStall: 10000,
  playback: 60000,
  cancellationDelay: 50,
} as const;

type SpeakOptions = {
  rate?: number;
  resume?: boolean;
  // Listening needs real French audio: report instead of reading with another language.
  requireFrenchVoice?: boolean;
  onUnavailable?: () => void;
};

export const useFrenchSpeech = ({ onFallback, onError }: {
  onFallback?: () => void;
  onError?: () => void;
} = {}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const activeRef = useRef(false);
  const activeNumberRef = useRef<number | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const requestRef = useRef(0);
  const retryDeviceRef = useRef<number | null>(null);
  const preparedRef = useRef<{ number: number; audio: HTMLAudioElement } | null>(null);

  const releasePrepared = useCallback(() => {
    const prepared = preparedRef.current;
    preparedRef.current = null;
    if (!prepared) return;
    try {
      prepared.audio.pause();
      prepared.audio.removeAttribute("src");
      prepared.audio.load();
    } catch {
      // An unavailable media engine must not prevent releasing our ownership.
    }
  }, []);

  const cancel = useCallback(() => {
    requestRef.current += 1;
    cleanupRef.current?.();
    cleanupRef.current = null;
    activeRef.current = false;
    activeNumberRef.current = null;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Always unlock the UI even if the browser engine rejects cancellation.
    }
    setIsPlaying(false);
  }, []);

  const preload = useCallback((number: number | null) => {
    // A lookup debounce can finish after the click has already switched to device speech.
    if (number !== null && activeRef.current && activeNumberRef.current === number) return preparedRef.current?.audio ?? null;
    if (retryDeviceRef.current !== number) retryDeviceRef.current = null;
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
    { rate = 1, resume = false, requireFrenchVoice = true, onUnavailable }: SpeakOptions = {},
  ) => {
    if (activeRef.current || !Number.isSafeInteger(number) || number < 0) return;
    // After a device failure a new tap retries speech directly, retaining the user gesture.
    const retryDevice = retryDeviceRef.current === number;
    cancel();
    const audio = retryDevice ? null : preload(number);
    const request = requestRef.current;
    const isCurrent = () => request === requestRef.current;
    activeNumberRef.current = number;
    activeRef.current = true;
    setIsPlaying(true);

    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (callback: () => void, delay: number) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (isCurrent()) callback();
      }, delay);
      timers.add(timer);
      return timer;
    };
    const clear = (timer: ReturnType<typeof setTimeout> | undefined) => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timers.delete(timer);
    };
    let utterance: SpeechSynthesisUtterance | null = null;
    let fallbackStarted = false;
    const disposeAudio = () => {
      if (!audio) return;
      audio.onended = null;
      audio.onerror = null;
      audio.onplaying = null;
      audio.ontimeupdate = null;
      try {
        audio.pause();
        // Keep the loaded source for replay; release only a failed or changed target.
        audio.currentTime = 0;
      } catch {
        // Teardown still needs to clear timers and unlock the controls.
      }
    };
    cleanupRef.current = () => {
      timers.forEach(clearTimeout);
      timers.clear();
      disposeAudio();
      if (utterance) {
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
      }
    };
    const finish = () => {
      if (isCurrent()) cancel();
    };
    const unavailable = () => {
      if (!isCurrent()) return;
      if (fallbackStarted) retryDeviceRef.current = number;
      else releasePrepared();
      finish();
      onUnavailable?.();
      onError?.();
    };
    let loadTimer: ReturnType<typeof setTimeout> | undefined;
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    let playbackTimer: ReturnType<typeof setTimeout> | undefined;
    const fallback = (direct = false) => {
      if (!isCurrent() || fallbackStarted) return;
      fallbackStarted = true;
      clear(loadTimer);
      clear(stallTimer);
      clear(playbackTimer);
      disposeAudio();
      releasePrepared();
      const startDevice = () => {
        try {
          const synth = window.speechSynthesis;
          if (!synth) return unavailable();
          const voices = synth.getVoices();
          const preferredVoice = pickFrenchVoice(voices);
          // An empty list can still be loading; give fr-FR a bounded chance to start.
          if (!preferredVoice && voices.length > 0 && requireFrenchVoice) return unavailable();
          utterance = new SpeechSynthesisUtterance(word);
          utterance.lang = "fr-FR";
          utterance.rate = rate;
          if (preferredVoice) utterance.voice = preferredVoice;
          let started = false;
          const startTimer = later(unavailable, SPEECH_DEADLINES.deviceStart);
          utterance.onstart = () => {
            if (!isCurrent() || started) return;
            started = true;
            clear(startTimer);
            later(unavailable, SPEECH_DEADLINES.playback);
            onFallback?.();
          };
          utterance.onend = finish;
          utterance.onerror = (event) => {
            if (!isCurrent()) return;
            if (event.error === "interrupted" || event.error === "canceled") finish();
            else unavailable();
          };
          synth.speak(utterance);
          if (resume && isCurrent() && synth.paused) synth.resume();
        } catch {
          unavailable();
        }
      };
      if (direct) startDevice();
      else later(startDevice, SPEECH_DEADLINES.cancellationDelay);
    };
    if (retryDevice) {
      fallback(true);
      return;
    }
    if (!audio) return unavailable();
    audio.playbackRate = rate;
    audio.preservesPitch = true;
    let started = false;
    let lastPosition = 0;
    const watchProgress = () => {
      clear(stallTimer);
      stallTimer = later(fallback, SPEECH_DEADLINES.recordingStall);
    };
    audio.onended = finish;
    audio.onerror = () => fallback();
    audio.onplaying = () => {
      if (!isCurrent() || fallbackStarted) return;
      clear(loadTimer);
      if (!started) {
        started = true;
        playbackTimer = later(unavailable, SPEECH_DEADLINES.playback);
      }
      watchProgress();
    };
    audio.ontimeupdate = () => {
      if (!isCurrent() || fallbackStarted || !started || audio.currentTime <= lastPosition) return;
      lastPosition = audio.currentTime;
      watchProgress();
    };
    loadTimer = later(fallback, SPEECH_DEADLINES.recordingStart);
    try {
      void audio.play().catch((error: unknown) => {
        if (!isCurrent() || fallbackStarted) return;
        // Blocked playback returns control with an error and allows a fresh user tap.
        if (error instanceof DOMException && error.name === "NotAllowedError") unavailable();
        else fallback();
      });
    } catch {
      fallback();
    }
  };

  return { isPlaying, speak, cancel, preload };
};
