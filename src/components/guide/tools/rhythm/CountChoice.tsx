"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { ChoiceGroup } from "@/components/ui/choice-group";
import style from "./practice.module.css";
import type { CountMode } from "./logic";

const key = "portal:guide-phrase-count";
const options = [{ value: "one", label: "1부터" }, { value: "zero", label: "0부터" }] as const;
let fallback: CountMode | null = null;

function subscribe(notify: () => void) {
  window.addEventListener(key, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(key, notify);
    window.removeEventListener("storage", notify);
  };
}
function read(): CountMode {
  if (fallback) return fallback;
  try {
    return window.localStorage.getItem(key) === "zero" ? "zero" : "one";
  } catch {
    return "one";
  }
}

export function useCountMode() {
  const readOnly = useStudentView() !== null;
  const saved = useSyncExternalStore(subscribe, read, (): CountMode => "one");
  const [preview, setPreview] = useState<CountMode | null>(null);
  const mode = readOnly ? preview ?? saved : saved;
  function change(next: CountMode) {
    if (readOnly) return setPreview(next);
    try {
      window.localStorage.setItem(key, next);
      fallback = null;
    } catch {
      fallback = next;
    }
    window.dispatchEvent(new Event(key));
  }
  return { mode, change };
}

export function CountChoice({ mode, change }: ReturnType<typeof useCountMode>) {
  const [notice, setNotice] = useState<CountMode | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <div className={`${style.choice} flex flex-wrap items-center gap-x-3 gap-y-1`}>
      <span className="text-ui text-secondary-foreground">세는 방식</span>
      <ChoiceGroup label="세는 방식" labelHidden variant="segment" options={options} value={mode}
        onChange={(next) => { change(next); setNotice(next); }} />
      <span role="status" className="text-xs text-muted-foreground">
        {notice && "바뀌는 자리는 같고 부르는 숫자만 다릅니다."}
      </span>
    </div>
  );
}
