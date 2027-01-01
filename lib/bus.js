export function createEventBus() {
  const listeners = new Map();
  return {
    on(name, fn) {
      if (typeof fn !== 'function') throw new TypeError('event listener must be a function');
      let set = listeners.get(name);
      if (!set) {
        set = new Set();
        listeners.set(name, set);
      }
      set.add(fn);
      return () => {
        set.delete(fn);
        if (set.size === 0) listeners.delete(name);
      };
    },
    emit(name, payload) {
      const set = listeners.get(name);
      if (!set) return;
      for (const fn of [...set]) {
        try {
          const result = fn(payload);
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch {
          // Event subscribers must not take down the Host loop.
        }
      }
    },
    names() {
      return [...listeners.keys()];
    },
    dispose() {
      listeners.clear();
    },
  };
}
