import { useEffect, useState } from 'react';

// The value, but only once it has stopped changing for `delay` ms. A search box then asks
// the server when the user pauses, not on every key they press.
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer); // typed again before the delay: start over
  }, [value, delay]);

  return debounced;
}
