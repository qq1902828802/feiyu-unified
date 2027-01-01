# SnowLuma SDK vendored copy

- Upstream package: `@snowluma/sdk`
- Version: 1.14.20
- Source: installed from the npm registry in the user's existing SurfCore workspace.
- License: upstream package metadata says "SEE LICENSE IN LICENSE"; no separate LICENSE file was shipped by the package.

The vendored dist has relative ESM imports normalized to include `.js` extensions so pure Node ESM can resolve it. This copy belongs to the new SurfCore 一体版 package and does not read the old plugin at runtime.
