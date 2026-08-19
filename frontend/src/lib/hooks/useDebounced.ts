"use client";

import { useEffect, useState } from "react";

/**
 * Delays a value until it stops changing.
 *
 * Used by the merchant search box: typing "Amazon" would otherwise fire six
 * requests. The input itself stays uncontrolled-feeling and instant; only the
 * value that reaches the query is delayed.
 */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
