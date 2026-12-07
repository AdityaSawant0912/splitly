"use client";

import { useEffect, useRef, useState } from "react";

// First tap arms for 3 s, second tap runs the action. -> [armed, onClick]
export default function useTwoTap(action) {
  const [armed, setArmed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  function onClick() {
    clearTimeout(timer.current);
    if (!armed) {
      setArmed(true);
      timer.current = setTimeout(() => setArmed(false), 3000);
      return;
    }
    setArmed(false);
    action();
  }
  return [armed, onClick];
}
