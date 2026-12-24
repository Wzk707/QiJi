"use client";

import { useEffect, useRef, useState } from "react";

export function useCampusZonePrompt() {
  const zoneRef = useRef<HTMLSelectElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [prompt, setPrompt] = useState(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function clearPrompt() {
    window.clearTimeout(timer.current);
    setPrompt(false);
  }

  function showPrompt() {
    window.clearTimeout(timer.current);
    setPrompt(true);
    zoneRef.current?.focus();
    timer.current = window.setTimeout(() => setPrompt(false), 2000);
  }

  return { zoneRef, prompt, showPrompt, clearPrompt };
}
