# react-kakao-maps-sdk notes

Sources (checked 2026-12-01):

- Docs: https://react-kakao-maps-sdk.jaeseokim.dev/docs/api and https://react-kakao-maps-sdk.jaeseokim.dev/docs/setup/withHook
- README and source: https://github.com/JaeSeoKim/react-kakao-maps-sdk (main at commit 1fffac0, MIT)
- npm `latest` is 1.2.2. Its peer dependencies are `react` / `react-dom` `^16.8 || ^17 || ^18 || ^19` and `kakao.maps.d.ts`.

Points marked "(source)" come from reading the library code, not from its prose docs. Re-check them after you upgrade.

## Install and types

- `npm install react-kakao-maps-sdk`.
- Types: the README says to add `"kakao.maps.d.ts"` to `compilerOptions.types` in `tsconfig.json`. That package
  is a peer dependency, so add it to the project explicitly.

## Loading: `useKakaoLoader`

```tsx
import { useKakaoLoader } from 'react-kakao-maps-sdk';

const KAKAO_LOADER_OPTIONS = {
  appkey: import.meta.env.VITE_KAKAO_JS_KEY,          // JavaScript key only
  libraries: ['clusterer', 'services'] as ('clusterer' | 'services' | 'drawing')[],
};

export function useKakaoMaps() {
  const [loading, error] = useKakaoLoader(KAKAO_LOADER_OPTIONS);
  return { loading, error };
}
```

- Signature: `useKakaoLoader(options: LoaderOptions): [loading: boolean, error: ErrorEvent]`.
- `LoaderOptions` (source): `appkey` (required), `libraries?`, `id?` (script element id), `url?` (default
  `//dapi.kakao.com/v2/maps/sdk.js`), `nonce?` (for CSP), `retries?` (default 3).
- The generated URL always appends `&autoload=false` and waits for `kakao.maps.load` (source).
- Docs: the hook does not remove the SDK on cleanup. Calls from many places load it only once. `Map` observes
  the loading state itself, so conditional rendering is not required.
- Singleton rules (source):
  - Options are compared field by field. `libraries` is compared in order.
  - With different options, the existing loader resets and is replaced. If the earlier load failed, it throws
    `Loader must not be called again with different options`.
  - If `window.kakao.maps` already exists (for example from a `<script>` tag), the loader warns and reuses it.
    Your options may not apply.
  - After an error, the loader retries with a growing delay up to `retries` times.
- `useInjectKakaoMapApi` is deprecated. Use `useKakaoLoader`.

## Getting the map instance

- `<Map center={{ lat, lng }} level={n} style={...} onCreate={setMap} />`. `onCreate` receives `kakao.maps.Map`.
- `ref` works too. The docs warn that the ref of `Map`/`Roadview` may not be set right at mount. The source
  comment recommends `onCreate` with `useState`.
- `useMap()` returns the map inside `<Map>` children. It throws outside `<Map>`.
- Event props: `onIdle`, `onBoundsChanged`, `onCenterChanged`, `onZoomChanged`, `onZoomStart`, `onClick`,
  `onDragEnd`, `onTileLoaded`, and others. Each receives the `kakao.maps.Map`.
- When `center` changes, the wrapper calls `setCenter`, or `panTo` when `isPanto` is set (source). Keep `center`
  stable and move the map imperatively on user intent.
- Resizing: the official wrapper sample "mapRelayout" calls `mapRef.current?.relayout()` after the container
  size changes.

## Overlays

- `MapMarker`: props `position: { lat, lng }`, `image?: { src, size: { width, height }, options? }`, `title`,
  `zIndex`, `opacity`, `clickable`, `draggable`, `onCreate`, `onClick`, and others. Children render in an InfoWindow.
  - (source) The marker is created once per component instance. Prop changes call `setPosition`, `setImage`,
    `setZIndex`, and so on. Use a stable `key` (the vehicle ID) so React keeps the instance and moves it in place.
  - (source) `image` is compared by `JSON.stringify`. Keep it a stable constant per icon type.
- `CustomOverlayMap`: props `position`, `clickable?`, `xAnchor?`, `yAnchor?`, `zIndex?`, `onCreate?`.
  Children are rendered through a React portal.
  - (source) A change to `position` calls `setPosition`. A change to `clickable`, `xAnchor`, or `yAnchor`
    recreates the overlay. Keep those constant.
- `Polyline` / `Polygon`: `path: { lat, lng }[] | { lat, lng }[][]`. (source) Path changes call `setPath`.
  Style props call `setOptions`.
- `Circle`: `center: { lat, lng }`, `radius` (m). (source) Changes call `setPosition` / `setRadius`.

## Clustering

- Wrap `MapMarker` children in `<MarkerClusterer averageCenter minLevel={...}>`. The README notes that the
  `clusterer` library must be loaded.
- Event props: `onClustered(target, clusters)`, `onClusterclick`, `onClusterdblclick`, `onClusterover`,
  `onClusterout`, `onClusterrightclick`, `onCreate`.
- (source) A nested `MapMarker` or `CustomOverlayMap` calls `clusterer.addMarker(obj)` on mount and
  `removeMarker(obj)` on unmount, not `setMap`. The Kakao reference documents `MarkerClusterer` for `Marker`
  objects only. Treat CustomOverlay clustering as undocumented by Kakao.
- (source, main at 1fffac0) The wrapper's context calls `addMarker(obj, true)` / `removeMarker(obj, true)`
  (`nodraw`). It then requests one coalesced redraw through an internal store. A source comment says this
  store was added for React 19 Strict Mode consistency. The published npm 1.2.2 build contains this code.

## Testing with the wrapper

The components call `new kakao.maps.*` during render and in layout effects (source). They need either a real
SDK in a browser or a complete `window.kakao` stub. Keep wrapper components thin. Put tracking logic (registry,
gap splitting, coordinate validation) in plain modules that you test without the SDK.
