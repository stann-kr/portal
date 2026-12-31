"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useGuideStage } from "../../GuideStage";
import { claimGuideAudio, releaseGuideAudio, type GuideAudio } from "../audio";

type Session = { id: number; audio: GuideAudio | null; time: number; clock: number | null; stalled: number };

type Client = {
  frame: (seconds: number, audio: GuideAudio | null) => boolean;
  silence: () => void;
  interrupt: (stageClosed?: boolean) => void;
};

/** 지난 프레임부터 흐른 시간. 소리 시계를 따르되, 시계가 멈추면(전화·기기 전환) 화면 시계로 이어 간다. */
function elapsed(run: Session): number {
  const time = performance.now() / 1000;
  const passed = Math.max(0, time - run.time);
  run.time = time;
  const context = run.audio?.context;
  if (!context || context.state !== "running") {
    run.clock = null;
    return passed;
  }
  const clock = context.currentTime;
  const before = run.clock;
  run.clock = clock;
  if (before === null) return passed;
  if (clock > before) {
    run.stalled = 0;
    return clock - before;
  }
  run.stalled += passed;
  return run.stalled > 0.25 ? passed : 0;
}

export function useTransport(client: Client) {
  const stage = useGuideStage();
  const closed = useRef(false);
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
    latest.current.interrupt(closed.current);
  }, [stop]);
  useLayoutEffect(() => {
    closed.current = stage === "closed";
    if (closed.current) interrupt();
  }, [interrupt, stage]);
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
  function claim(run: Session) {
    void claimGuideAudio(interrupt).then(audio => {
      if (run !== session.current) return;
      run.audio = audio;
      setSilent(!audio);
    });
  }
  /** 손을 뗄 때 부른다. 멈춰 있어도 소리를 미리 허용받아, 다음에 누르고 있는 동안 바로 들린다. */
  function prime() {
    if (document.hidden || closed.current) return;
    if (session.current) wake();
    else void claimGuideAudio(interrupt).then(() => { if (!session.current) releaseGuideAudio(interrupt); });
  }
  /** 조작할 때마다 부른다. 휴대폰은 손을 뗄 때에야 소리를 허용하기도 하므로, 아직 소리가 없으면 다시 청한다. */
  function wake() {
    if (document.hidden || closed.current) return;
    if (session.current) {
      if (session.current.audio?.context.state !== "running") claim(session.current);
      return;
    }
    const run: Session = { id: 0, audio: null, time: performance.now() / 1000, clock: null, stalled: 0 };
    session.current = run;
    claim(run);
    function frame() {
      if (run !== session.current) return;
      let active = false;
      try {
        active = latest.current.frame(elapsed(run), run.audio);
      } catch (error) {
        // 한 프레임이 실패해도 도구가 굳지 않게 멈춘 상태로 돌려놓는다. 다시 누르면 새로 시작한다.
        console.error(error);
        interrupt();
        return;
      }
      if (active) run.id = requestAnimationFrame(frame);
      else {
        stop();
        releaseGuideAudio(interrupt);
      }
    }
    run.id = requestAnimationFrame(frame);
  }
  return { wake, prime, silent };
}
