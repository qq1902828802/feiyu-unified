import assert from 'node:assert/strict';

let loaded = null;
const fakeReact = {
  createElement: () => null,
  useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (value) => ({ current: value }),
};
globalThis.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      assert.equal(id, '@local/surfcore-unified');
      loaded = factory((name) => {
        assert.equal(name, 'react');
        return fakeReact;
      });
    },
  },
};
await import('../client.js');
assert.ok(loaded, 'client module did not register');
assert.equal(typeof loaded.apply, 'function');
assert.deepEqual(loaded.inject, ['slots', 'locale', 'connection', 'remote', 'remote.commands', 'commandUi', 'contextMenus', 'uiWorkspace']);
assert.equal(typeof loaded.UnifiedSettings, 'function');
assert.equal(loaded.TABS, undefined);
console.log('client loader test OK');
