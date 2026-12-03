import { useEffect, useState } from "react";

/**
 * Current time, re-rendered every `stepMs` on boundaries aligned to the wall
 * clock (whole seconds, half seconds…). Display values are always computed
 * from this absolute time, so a late render can never delay the countdown.
 */
export function useNow(stepMs = 250, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const t = Date.now();
      timer = setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, stepMs - (t % stepMs) + 2);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [stepMs, active]);
  return now;
}
