"use client";

import { useEffect, useRef, useState } from "react";
import { canUseLocalSpeech, startLocalSpeech, type LocalSpeech } from "../lib/local-speech";
import { countHallelujahs, createSpeechCounter, speechRecognitionConstructor, type SpeechRecognizer } from "../lib/speech";

type MicStatus = "idle" | "starting" | "loading" | "listening" | "reconnecting" | "stopping";
type Session = {
  stop?: () => void;
  abort?: () => void;
  restart?: ReturnType<typeof setTimeout>;
  shouldRestart: boolean;
};

const micDenied = "Microphone access was denied. Allow microphone access for this page to count by voice.";
const noMic = "No microphone is available. Check that a microphone is connected and available to your browser.";
const unsupported = "Voice counting needs microphone access in a supported browser. Open the app in Chrome or Safari using HTTPS or localhost.";

function closeSession(session: Session | null) {
  if (!session) return;
  clearTimeout(session.restart);
  session.abort?.();
}

function releaseNative(recognition: SpeechRecognizer) {
  recognition.onstart = null;
  if ("onaudiostart" in recognition) recognition.onaudiostart = null;
  if ("onaudioend" in recognition) recognition.onaudioend = null;
  recognition.onend = null;
  recognition.onerror = null;
  recognition.onresult = null;
  recognition.abort();
}

export function useHallelujahCounter(onCount: (count: number) => boolean) {
  const sessionRef = useRef<Session | null>(null);
  const preferLocal = useRef(false);
  const [status, setStatus] = useState<MicStatus>("idle");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(0);
  const [local, setLocal] = useState(false);

  useEffect(() => () => {
    closeSession(sessionRef.current);
    sessionRef.current = null;
  }, []);

  function cancel() {
    const session = sessionRef.current;
    sessionRef.current = null;
    closeSession(session);
    setPending(0);
    setStatus("idle");
  }

  function stop() {
    const session = sessionRef.current;
    if (!session?.stop) {
      cancel();
      return;
    }
    if (!session.shouldRestart) return;

    session.shouldRestart = false;
    setStatus("stopping");
    session.stop();
  }

  function start(boostQuietSpeech = false) {
    if (sessionRef.current) return true;
    const Recognition = speechRecognitionConstructor();
    const localAvailable = canUseLocalSpeech();
    if (!Recognition && !localAvailable) {
      setMessage(unsupported);
      return false;
    }
    if (boostQuietSpeech && !localAvailable) {
      setMessage("Mic boost requires on-device audio support. Turn it off to use the browser’s voice recognition.");
      return false;
    }

    const session: Session = { shouldRestart: true };
    sessionRef.current = session;
    setMessage("");
    setStatus("starting");

    function report(error: string) {
      let explanation = "Voice counting couldn’t start. Try again or open the app in your web browser.";
      if (error === "not-allowed" || error === "service-not-allowed") explanation = micDenied;
      else if (error === "audio-capture") explanation = noMic;
      else if (error === "network") {
        explanation = "The browser’s speech service is unavailable. Open the app in Chrome or Safari to try voice again.";
      } else if (error === "audio-suspended") {
        explanation = "Your browser paused microphone audio. Tap Start listening to resume on-device voice.";
      } else if (error === "local-failed") {
        explanation = "On-device voice couldn’t start. Tap Start listening to retry. If you’re in a preview, open the app in your web browser.";
      }
      cancel();
      setMessage(explanation);
    }

    function handleCount(added: number, tentative: number) {
      setPending(tentative);
      if (added && onCount(added)) stop();
    }

    function reconnect(connect: () => void) {
      session.abort = undefined;
      session.stop = undefined;
      setPending(0);
      if (!session.shouldRestart) {
        cancel();
        return;
      }
      setStatus("reconnecting");
      session.restart = setTimeout(connect, 300);
    }

    function connectLocal() {
      setLocal(true);
      setStatus("loading");
      setMessage("Setting up on-device voice. The first load is about 40 MB.");
      const speech: LocalSpeech = startLocalSpeech({
        onPreparing: () => setMessage("Microphone is on. Catching up while voice recognition loads…"),
        onListening: () => {
          setMessage("");
          setStatus("listening");
        },
        onTranscript: (transcript, isFinal) => {
          const matches = countHallelujahs(transcript);
          handleCount(isFinal ? matches : 0, isFinal ? 0 : matches);
        },
        onEnd: () => reconnect(connectLocal),
        onError: report,
      });
      session.stop = speech.stop;
      session.abort = speech.abort;
    }

    function connectNative(Recognition: new () => SpeechRecognizer) {
      setLocal(false);
      const recognition = new Recognition();
      const countSpeech = createSpeechCounter();
      let audioEnded = false;
      let endTimer: ReturnType<typeof setTimeout> | undefined;

      function release() {
        clearTimeout(endTimer);
        releaseNative(recognition);
      }

      function finish() {
        if (session.abort !== release) return;
        release();
        reconnect(() => connectNative(Recognition));
      }

      function waitForEnd() {
        audioEnded = true;
        if (session.shouldRestart) setStatus("reconnecting");
        // Give the service a chance to flush final results before recovering.
        endTimer ??= setTimeout(finish, 1_200);
      }

      session.stop = () => {
        waitForEnd();
        recognition.stop();
      };
      session.abort = release;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      const markListening = () => setStatus(session.shouldRestart ? "listening" : "stopping");
      if ("onaudiostart" in recognition) recognition.onaudiostart = markListening;
      else recognition.onstart = markListening;
      if ("onaudioend" in recognition) recognition.onaudioend = waitForEnd;
      recognition.onresult = (event) => {
        if (!audioEnded) markListening();
        const { added, pending } = countSpeech(event);
        handleCount(added, pending);
      };
      recognition.onerror = ({ error }) => {
        if (error === "no-speech" || error === "aborted") {
          waitForEnd();
          return;
        }
        if ((error === "network" || error === "language-not-supported") && localAvailable && session.shouldRestart) {
          session.abort?.();
          preferLocal.current = true;
          setPending(0);
          connectLocal();
          return;
        }
        report(error);
      };
      recognition.onend = finish;

      try {
        recognition.start();
      } catch (error) {
        const denied = error instanceof DOMException &&
          (error.name === "NotAllowedError" || error.name === "SecurityError");
        report(denied ? "not-allowed" : "start-failed");
      }
    }

    if (Recognition && !preferLocal.current && !boostQuietSpeech) connectNative(Recognition);
    else connectLocal();
    return sessionRef.current === session;
  }

  return { status, message, pending, local, start, stop, cancel };
}
