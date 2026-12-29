"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { claimGuideAudio, releaseGuideAudio, type GuideAudio } from "../audio";

type Session = { id: number; audio: GuideAudio | null; time: number };

type Client = {
  frame: (seconds: number, audio: GuideAudio | null) => boolean;
  silence: () => void;
  interrupt: () => void;
};

export function useTransport(client: Client) {
  const latest = useRef(client);
  const [silent, setSilent] = useState(false);
  const session = useRef<Session | null>(null);
  useEffect(() => { latest.current = client; });
  const stop = useCallback(function halt() {
    if (!session.current) return;
    cancelAnimationFrame(session.current.id);
    session.current = null;
    latest.current.silence();
  }, []);
  const interrupt = useCallback(function pause() {
    if (!session.current) return;
    stop();
    releaseGuideAudio(pause);
    latest.current.interrupt();
  }, [stop]);
  useEffect(() => {
    function hidden() { if (document.hidden) interrupt(); }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", interrupt);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", interrupt);
      stop();
      releaseGuideAudio(interrupt);
    };
  }, [interrupt, stop]);
  function wake() {
    if (session.current || document.hidden) return;
    const run: Session = { id: 0, audio: null, time: performance.now() / 1000 };
    session.current = run;
    void claimGuideAudio(interrupt).then(audio => {
      if (run !== session.current) return;
      run.audio = audio;
      setSilent(!audio);
      if (audio) run.time = audio.context.currentTime;
    });
    function frame() {
      if (run !== session.current) return;
      const now = run.audio?.context.currentTime ?? performance.now() / 1000;
      const active = latest.current.frame(Math.max(0, now - run.time), run.audio);
      run.time = now;
      if (active) run.id = requestAnimationFrame(frame);
      else {
        stop();
        releaseGuideAudio(interrupt);
      }
    }
    run.id = requestAnimationFrame(frame);
  }
  return { wake, silent };
}
