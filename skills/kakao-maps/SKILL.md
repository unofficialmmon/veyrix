---
name: kakao-maps
description: Builds and reviews Kakao Maps JavaScript SDK code in React + TypeScript apps - SDK loading, map lifecycle, live markers and CustomOverlays, clustering, polylines, polygon/circle geofences, coordinates and key handling. Use when adding or changing a Kakao map, kakao.maps.* calls, react-kakao-maps-sdk components, vehicle tracking layers, or Kakao app key setup.
---

# Kakao Maps (Web JavaScript SDK) for React + TypeScript

Use this Skill for real-time tracking UIs built on the Kakao Maps Web API, either directly or through
`react-kakao-maps-sdk`. Every API fact here comes from the official docs listed in [Sources](#sources).
For full signatures, read [references/api-reference.md](references/api-reference.md). For the React
wrapper, read [references/react-kakao-maps-sdk.md](references/react-kakao-maps-sdk.md).

## Safe defaults for tracking UIs

Keep these unless the project's `AGENTS.md` states a different rule; project rules win.

- Only the public Kakao **JavaScript key** goes to the browser. REST API keys and Admin keys stay on the server.
- Never interpolate, smooth, snap, or invent coordinates. Draw only points that the backend reported.
- Raw HTTP (Local REST API, tracking APIs) lives behind an adapter. Map components call the adapter, not `fetch`.
- Keep all `kakao.maps.*` calls behind a small map adapter module so that unit tests can stub `window.kakao`.

## 1. Load the SDK exactly once

Script URL (official guide):

```text
//dapi.kakao.com/v2/maps/sdk.js?appkey=<JS_KEY>&libraries=services,clusterer,drawing&autoload=false
```

- `appkey`: the app's **JavaScript key**. It works only on JavaScript SDK domains that are registered for that key
  in Kakao Developers. Other origins are rejected. Register every origin you use (for example
  `http://localhost:5173`, staging, production). Up to 10 domains; wildcards are allowed.
- `libraries`: load only what you use. `clusterer` gives `MarkerClusterer`. `services` gives `Geocoder` and
  `Places`. `drawing` gives `DrawingManager`/`Toolbox`. The docs say each library must be loaded separately before use.
- `autoload=false` + `kakao.maps.load(callback)`: required when you insert the script dynamically. Objects are
  not usable until the callback runs.
- The guide's protocol-relative `//` URL follows the page protocol.

Choose **one** loading path for the whole app:

- **react-kakao-maps-sdk**: call `useKakaoLoader({ appkey, libraries })` once near the app root. Define the
  options object at module level. The loader is a singleton. Calling it again with equal options does not reload.
  Different options reset the loader. After a failed load, different options throw. `libraries` is compared in
  order, so always use the same order. Do not also add a `<script>` tag. If `window.kakao.maps` already exists,
  the loader only warns and reuses it, and your options may not apply.
- **Hand-rolled**: keep one module-level `Promise` that appends the script with `autoload=false`, and resolve it
  inside `kakao.maps.load`. Return the same promise on every call.

Read the key with `import.meta.env.VITE_KAKAO_JS_KEY`. Vite puts every `VITE_*` value into the client bundle,
and Vite warns not to store secrets there. That is acceptable only for the JavaScript key, because it is public
by design and restricted by domain. Never give a REST or Admin key a `VITE_` prefix. Keep real values in
`.env.local` (Vite advises git-ignoring `*.local`) or inject them in CI. Never commit them.

## 2. Map lifecycle in React 19

Create the map once and keep it in a ref. React Strict Mode runs one extra setup+cleanup cycle for every
Effect in development, so guard creation:

```tsx
const containerRef = useRef<HTMLDivElement>(null);
const mapRef = useRef<kakao.maps.Map | null>(null);

useEffect(() => {
  if (!containerRef.current || mapRef.current) return;      // create once
  mapRef.current = new kakao.maps.Map(containerRef.current, {
    center: new kakao.maps.LatLng(37.5665, 126.978),         // (lat, lng)
    level: 5,
  });
}, []);

useEffect(() => {                                             // listeners: add + remove
  const map = mapRef.current;
  if (!map) return;
  const onIdle = () => reportViewport(map.getBounds(), map.getLevel());
  kakao.maps.event.addListener(map, 'idle', onIdle);
  return () => kakao.maps.event.removeListener(map, 'idle', onIdle);
}, []);
```

- `removeListener(target, type, handler)` needs the **same handler reference** that you added.
- The `Map` reference lists no destroy method. On unmount: remove listeners, call `setMap(null)` on overlays,
  call `clusterer.clear()`, and drop the refs.
- `relayout()`: you **must** call it after you change the container size (sidebar collapse, tab switch, split
  pane). The SDK calls it automatically only for `window` resize.
- Events: `idle` fires after center or level changes, but not during animation. Use it for viewport queries.
  `bounds_changed`, `center_changed`, and `zoom_changed` fire on every change. Debounce or avoid heavy work there.
- Fit to data: build `new kakao.maps.LatLngBounds()`, call `extend(latlng)` for each point, check
  `isEmpty()`, then call `map.setBounds(bounds, top?, right?, bottom?, left?)`. Default padding is 32 px.
  Missing padding values follow CSS padding shorthand rules.
- Do not re-center on every live update. That fights the operator's panning. Re-center only on an explicit user action.

With `react-kakao-maps-sdk`, use `<Map onCreate={setMap} ...>` (or a ref) to get the instance. The wrapper
calls `setCenter` (or `panTo` with `isPanto`) whenever the `center` prop changes. Never bind `center` to live vehicle data.

## 3. Live markers and CustomOverlays

- Create one object per vehicle ID and keep them in a `Map<vehicleId, kakao.maps.Marker | kakao.maps.CustomOverlay>`.
- When data arrives, call `setPosition(new kakao.maps.LatLng(lat, lng))` on the existing object. Do not
  destroy and recreate it. Change looks with `setImage`, `setZIndex`, `setVisible`, `setOpacity`, or `setContent`.
- Remove a vehicle with `setMap(null)` and delete it from the registry. `setMap(null)` removes the object from the map.
- Batch incoming socket or polling messages. Keep only the latest reported fix per vehicle, then apply them in
  one pass (for example once per animation frame). Do not animate between fixes. A tween draws positions that
  were never reported.
- `CustomOverlay` takes `content` as a DOM node or an HTML string, plus `xAnchor`/`yAnchor` (default 0.5)
  and `clickable` (true stops map events from content clicks). Never build `content` strings from untrusted
  data. Create DOM nodes and set `textContent` instead.
- In a CustomOverlay content handler, `kakao.maps.event.preventMap()` stops the map from handling that event.
- Custom marker icons: `new kakao.maps.MarkerImage(src, new kakao.maps.Size(w, h), { offset: new kakao.maps.Point(x, y) })`.
  The default anchor is the bottom center of the image. Create one `MarkerImage` per icon type and share it across markers.

## 4. Clustering

- Requires `libraries=clusterer`. Create the markers **without** `map`, then add them to the clusterer
  (official sample).
- `new kakao.maps.MarkerClusterer({ map, gridSize, averageCenter, minLevel, minClusterSize, disableClickZoom })`.
  Defaults: `gridSize` 60 px, `minClusterSize` 2, `minLevel` 0.
- Batch changes: `addMarkers(list, true)` / `removeMarkers(list, true)` skip the redraw (`nodraw`). Call `redraw()` once afterwards.
- `clusterclick` passes a `Cluster`. Set `disableClickZoom: true` if you handle the click yourself. The docs say
  zoom-on-click can make the handler receive the wrong cluster. `clusterdblclick` fires only with `disableClickZoom: true`.
- **Unverified**: the docs do not say whether `setPosition` on a clustered marker re-clusters it. Check this in
  a browser. If it does not, call `redraw()` after each batch.
- **CustomOverlay in a clusterer**: the Kakao reference types `markers` as `Array<Marker>` only. The
  `react-kakao-maps-sdk` source passes a nested `CustomOverlayMap` to `addMarker`, but Kakao does not document
  this. Prefer `Marker` + `MarkerImage` for clustered objects. Show a CustomOverlay only for the selected vehicle.

## 5. Movement history (Polyline)

- `new kakao.maps.Polyline({ map, path: LatLng[], strokeWeight, strokeColor, strokeOpacity, strokeStyle, endArrow, zIndex })`.
  Defaults: weight 3, color `#F10000`, opacity 0.6, style `solid`.
- `strokeStyle` values: `solid`, `shortdash`, `shortdot`, `shortdashdot`, `shortdashdotdot`, `dot`, `dash`,
  `dashdot`, `longdash`, `longdashdot`, `longdashdotdot`.
- Append points with `setPath(newPath)`. Do not create a new polyline per update. `getLength()` returns meters.
- **Gaps are data**: if the backend marks a gap (missing fixes, device offline), end the segment and start a new
  `Polyline`. Never bridge the gap with a synthetic point or a smoothed curve. `path` also accepts `LatLng[][]`,
  but the docs do not define how a polyline renders it. Separate objects are the safe choice.

## 6. Geofences (Polygon, Circle)

- `new kakao.maps.Polygon({ map, path, fillColor, fillOpacity, stroke* })`. Default `fillOpacity` is **0**, so
  set it if you want a fill. `path: LatLng[][]` draws holes (official "donut" sample). `getArea()` returns m².
- `new kakao.maps.Circle({ map, center, radius, ... })`. `radius` is in meters. Use `setPosition`, `setRadius`,
  and `getBounds()`.
- Update geometry with `setPath` / `setOptions`. Remove with `setMap(null)`.
- The SDK has no point-in-polygon test. `LatLngBounds.contain` tests a rectangle only. Let the backend decide
  geofence entry and exit. The map only displays the result.
- `drawing` library: load it only for operator geofence editing. `DrawingManager.getData()` returns `x`
  (longitude) and `y` (latitude) with `"coordinate": "wgs84"`. Convert carefully before you save.

## 7. Coordinates

- `new kakao.maps.LatLng(latitude, longitude)` takes WGS84, **latitude first**.
- The Local REST API and `services.Geocoder.coord2Address(x, y, ...)` use **x = longitude, y = latitude**.
  Name fields `lat`/`lng` in your domain types and convert only inside the adapter.
- Validate each point at the adapter boundary (finite numbers, plausible range). Drop or flag invalid points.
  Never repair them by guessing.

## 8. Keys and services

- JavaScript key: browser only, domain-restricted. `services.Geocoder` and `services.Places` run in the
  browser with this key when `libraries=services` is loaded. Their callbacks receive `(result, status)`.
  Check `status === kakao.maps.services.Status.OK` (other values: `ZERO_RESULT`, `ERROR`).
- REST API key (Local API: `Authorization: KakaoAK ${REST_API_KEY}`): call it from your server or BFF
  through the HTTP adapter. Kakao adds REST API keys with client secret enabled, and you can restrict
  calls to registered server IPs.
- Admin key: Kakao says to call it from the server only and never store it in source code.
- If a key may have leaked, create a duplicate key, switch to it, then delete the original. Kakao does not
  disable the original automatically.

## 9. Performance

The official docs publish **no** marker-count limits or performance numbers. Do not quote any. Measure in your
app. What the docs do support: use `MarkerClusterer` for dense sets, `nodraw` + `redraw()` for batches,
`setPosition` instead of recreating objects, and `minLevel` to turn clustering off at close zoom.

## 10. Testing

- The SDK is a browser script from `dapi.kakao.com`, and it requires a registered domain. It cannot run in
  Node unit tests.
- In unit tests, stub `window.kakao` (or inject a fake adapter) with only the members you use: `maps.LatLng`,
  `Map`, `Marker`, `event.addListener`/`removeListener`, and so on. Assert calls such as
  `setPosition` and `setMap(null)`.
- Test coordinate conversion and gap splitting as pure functions without the SDK.
- Cover the real SDK with a few browser E2E tests on a registered origin (for example localhost).

## Sources

Checked 2026-12-01.

- Kakao Maps Web API guide: https://apis.map.kakao.com/web/guide/ (key setup, script URL, `libraries`, LatLng order)
- Kakao Maps Web API reference: https://apis.map.kakao.com/web/documentation/ (Map, LatLng, LatLngBounds, event, Marker, MarkerImage, CustomOverlay, Polyline, Polygon, Circle, StrokeStyles, services, MarkerClusterer, drawing, `kakao.maps.load`)
- Kakao sample, clusterer: https://apis.map.kakao.com/web/sample/basicClusterer/
- Kakao sample, setBounds: https://apis.map.kakao.com/web/sample/setBounds/
- Kakao sample, multiple marker control: https://apis.map.kakao.com/web/sample/multipleMarkerControl/
- Kakao Developers, app keys and JS SDK domains: https://developers.kakao.com/docs/latest/ko/app-setting/app
- Kakao Developers, Local REST API: https://developers.kakao.com/docs/latest/ko/local/dev-guide
- react-kakao-maps-sdk docs: https://react-kakao-maps-sdk.jaeseokim.dev/docs/setup/withHook , https://react-kakao-maps-sdk.jaeseokim.dev/docs/api , https://react-kakao-maps-sdk.jaeseokim.dev/docs/sample/map/mapRelayout
- react-kakao-maps-sdk README and source (MIT), main at commit 1fffac0; npm latest 1.2.2: https://github.com/JaeSeoKim/react-kakao-maps-sdk
- Vite env variables: https://vite.dev/guide/env-and-mode
- React Strict Mode: https://react.dev/reference/react/StrictMode
