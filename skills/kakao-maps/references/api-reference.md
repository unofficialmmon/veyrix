# Kakao Maps Web API: tracking-relevant reference

Condensed from https://apis.map.kakao.com/web/documentation/ and https://apis.map.kakao.com/web/guide/
(checked 2026-12-01). This file lists only the members a tracking console needs. Read the official page for
everything else.

## Loading

| Item | Behavior |
|---|---|
| `//dapi.kakao.com/v2/maps/sdk.js?appkey=KEY` | Loads the SDK. The guide says the script must come before the code that uses it. |
| `&libraries=services,clusterer,drawing` | Optional libraries. Only these three exist. |
| `&autoload=false` | Required with `kakao.maps.load` for dynamic insertion. |
| `kakao.maps.load(callback)` | Runs `callback` after the SDK has loaded. Accessing objects earlier throws an error. |
| `kakao.maps.disableHD()` | Disables HD tiles. Call it before you create any `Map` or `Roadview`. |

## Map

`new kakao.maps.Map(container, options)`

- `options.center: LatLng` (required). `level` (default 3). `draggable`, `scrollwheel`, `disableDoubleClick`,
  `disableDoubleClickZoom`, `keyboardShortcuts` (default false), `tileAnimation` (default true).
- `setCenter(latlng)`, `getCenter()`, `setLevel(level, { animate?, anchor? })`, `getLevel()`.
  Level range: ROADMAP 1-14, SKYVIEW/HYBRID 0-14. `animate` works only when the level changes by 2 or less.
- `setBounds(bounds[, top, right, bottom, left])`: fits the bounds into view. Default padding is 32. A partial
  padding list follows CSS padding shorthand rules.
- `getBounds(): LatLngBounds`.
- `panTo(latlngOrBounds[, padding])`: smooth move. Without animation when the distance exceeds the map size.
  `padding` applies only to bounds (default 32).
- `jump(center, level, options)`: moves center and level together.
- `setMinLevel(n)`, `setMaxLevel(n)`: limit zoom.
- `setDraggable(bool)`, `setZoomable(bool)`: user interaction toggles. Programmatic `setLevel` still works.
- `relayout()`: you must call it after you resize the container. The SDK calls it automatically on `window` resize.
- `addControl(control, kakao.maps.ControlPosition.X)` with `new kakao.maps.ZoomControl()` / `MapTypeControl()`.
- No destroy or dispose method is listed.

Map events (`kakao.maps.event.addListener(map, type, fn)`):

| Event | When | Args |
|---|---|---|
| `center_changed` | center changed | - |
| `zoom_start` | just before a level change | - |
| `zoom_changed` | level changed | - |
| `bounds_changed` | visible area changed | - |
| `idle` | center or level changed. Not fired during animation. | - |
| `tilesloaded` | all tiles loaded after a move or zoom. Not fired for tiny moves that load no tiles. | - |
| `click`, `dblclick`, `rightclick`, `mousemove` | pointer | `MouseEvent` (`latLng`, `point`) |
| `dragstart`, `drag`, `dragend` | drag | - |
| `maptypeid_changed` | base tile type changed | - |

## event namespace

- `addListener(target, type, handler)`, `removeListener(target, type, handler)`: use the same handler reference.
- `trigger(target, type, data)`: fires a (custom) event.
- `preventMap()`: call it inside a CustomOverlay content handler or an external element handler to stop the map
  from handling that event. Map events work normally again afterwards.

## LatLng / LatLngBounds

- `new kakao.maps.LatLng(latitude, longitude)`: WGS84. Methods: `getLat()`, `getLng()`, `equals()`, `toString()`, `toCoords()`.
- `new kakao.maps.LatLngBounds(sw?, ne?)`: with no arguments it creates an empty bounds. Methods: `extend(latlng)`,
  `isEmpty()`, `contain(latlng)` (rectangle test), `getSouthWest()`, `getNorthEast()`, `equals()`.

## Marker / MarkerImage

`new kakao.maps.Marker({ map?, position, image?, title?, draggable?, clickable?, zIndex?, opacity? })`

- `setMap(map | null)`: null removes the marker. `getMap()`.
- `setPosition(latlng)`, `getPosition()`, `setImage(img)`, `setZIndex(n)`, `setVisible(bool)`,
  `setTitle(s)`, `setOpacity(n)`, `setClickable(bool)`. With `clickable` true, a marker click does not trigger the map click event.
- Events: `click`, `mouseover`, `mouseout`, `rightclick`, `dragstart`, `dragend`.

`new kakao.maps.MarkerImage(src, size: Size, { offset?: Point, alt?, shape?, coords?, spriteOrigin?, spriteSize? })`

- The default `offset` is the bottom center of the image. `shape`/`coords` map to HTML `<area>` attributes.

## CustomOverlay

`new kakao.maps.CustomOverlay({ map?, position, content: Node | string, xAnchor?, yAnchor?, zIndex?, clickable? })`

- `xAnchor`/`yAnchor` range 0-1, default 0.5. With `clickable: true`, content clicks do not reach the map.
- `setMap(map | null)`, `setPosition(latlng)`, `getPosition()`, `setContent(node | string)`, `getContent()`,
  `setVisible(bool)`, `setZIndex(n)`.

## Polyline

`new kakao.maps.Polyline({ map?, path, strokeWeight?, strokeColor?, strokeOpacity?, strokeStyle?, endArrow?, zIndex? })`

- `path: LatLng[] | LatLng[][]`. Defaults: weight 3, color `#F10000`, opacity 0.6, style `solid`.
- `setMap`, `setOptions(opts)`, `setPath(LatLng[])`, `getPath()`, `getLength()` (meters), `setZIndex`.
- Events: `mouseover`, `mouseout`, `mousemove`, `mousedown`, `click` (with `MouseEvent`).

## Polygon

`new kakao.maps.Polygon({ map?, path, fillColor?, fillOpacity?, strokeWeight?, strokeColor?, strokeOpacity?, strokeStyle?, zIndex? })`

- `path: LatLng[] | LatLng[][]`. Defaults: fill `#F10000` with **opacity 0**, stroke 3 / `#F10000` / 0.6 / `solid`.
- `setMap`, `setOptions`, `setPath`, `getPath`, `getLength()` (m), `getArea()` (m²), `setZIndex`.
- Holes: see the official sample "구멍난 다각형 만들기" (donut).

## Circle

`new kakao.maps.Circle({ map?, center, radius, fill*, stroke*, zIndex? })`

- `radius` is in meters. `setPosition(latlng)`, `getPosition()`, `setRadius(m)`, `getRadius()`, `getBounds()`,
  `setOptions`, `setMap`, `setZIndex`.

## StrokeStyles

`solid`, `shortdash`, `shortdot`, `shortdashdot`, `shortdashdotdot`, `dot`, `dash`, `dashdot`, `longdash`,
`longdashdot`, `longdashdotdot`. Pass the value as a string to `strokeStyle`.

## MarkerClusterer (`libraries=clusterer`)

`new kakao.maps.MarkerClusterer({ map, markers?, gridSize?, averageCenter?, minLevel?, minClusterSize?, styles?, texts?, calculator?, disableClickZoom?, clickable?, hoverable? })`

| Option | Default |
|---|---|
| `gridSize` (px) | 60 |
| `averageCenter` | false |
| `minLevel` (no clustering below this level) | 0 |
| `minClusterSize` | 2 |
| `calculator` | `[10, 100, 1000, 10000]` (ascending when given as an array) |
| `disableClickZoom` | false |
| `clickable` / `hoverable` | true |

- `addMarker(m[, nodraw])`, `removeMarker(m[, nodraw])`, `addMarkers(list[, nodraw])`, `removeMarkers(list[, nodraw])`,
  `clear()`, `redraw()`. With `nodraw` true, the clusterer does not redraw.
- Setters: `setGridSize`, `setMinClusterSize`, `setAverageCenter`, `setMinLevel`, `setTexts`, `setCalculator`, `setStyles`.
- Events: `clusterclick`, `clusterover`, `clusterout`, `clusterdblclick` (only with `disableClickZoom: true`),
  `clusterrightclick` (each receives a `Cluster`), and `clustered` (receives `Cluster[]`).
- `Cluster`: `getCenter()`, `getBounds()`, `getSize()`, `getMarkers()`, `getClusterMarker()`.
- Official sample: markers that the clusterer manages are created without `map`.

## services (`libraries=services`)

- `kakao.maps.services.Status`: `OK`, `ZERO_RESULT`, `ERROR`.
- `new kakao.maps.services.Geocoder()`:
  - `addressSearch(addr, cb, { page?, size?, analyze_type? })`.
  - `coord2Address(x, y, cb, { input_coord? })`, where x = longitude and y = latitude.
  - `coord2RegionCode(x, y, cb, opts)`.
  - `transCoord(x, y, cb, { input_coord, output_coord })`.
  - Results follow the Local REST API response format.
- `new kakao.maps.services.Places([map])`: `keywordSearch(keyword, cb, opts)`, `categorySearch(code, cb, opts)`.
  When you pass a map, `location` defaults to the map center. Set `useMapBounds` to use the visible area.
- `kakao.maps.services.Coords`: `WGS84`, `WCONGNAMUL`, `CONGNAMUL`, `WTM`, `TM`. The default input and output is WGS84.

## drawing (`libraries=drawing`)

- `new kakao.maps.drawing.DrawingManager({ map, drawingMode?: OverlayType[], guideTooltip?, polygonOptions?, circleOptions?, ... })`.
- `OverlayType`: `MARKER`, `RECTANGLE`, `CIRCLE`, `ELLIPSE`, `POLYLINE`, `ARROW`, `POLYGON`.
- `select(type[, index])`, `cancel()`, `undo()`, `redo()` (up to 20 stored states), `undoable()`, `redoable()`,
  `getData([types])`, `getOverlays([types])`, `put(type, param1[, param2])`, `remove(overlay)`.
- Events via `manager.addListener(...)`: `select`, `drawstart`, `draw`, `drawend`, `drawnext`, `cancel`, `remove`, `state_changed`.
- `getData()` items carry `x` (lng), `y` (lat), and `"coordinate": "wgs84"`.

## Kakao Developers key facts

Source: https://developers.kakao.com/docs/latest/ko/app-setting/app and https://developers.kakao.com/docs/latest/ko/local/dev-guide

- JavaScript key: usable only from registered JavaScript SDK domains. Other requests are rejected. Up to 10
  domains. `http://`, `https://`, and `file://` are accepted. Wildcards are allowed.
- REST API key: added with client secret enabled. You can restrict calls to registered IP addresses (up to 10).
- Admin key: call it from the server only. Do not store it in source code.
- Rotation: create a duplicate key, switch the service to it, then delete the original. A duplicate does not
  disable the original.
- Local API: `Authorization: KakaoAK ${REST_API_KEY}`. Address search `GET https://dapi.kakao.com/v2/local/search/address.json`.
  Coord-to-address `.../v2/local/geo/coord2address.json`. Keyword search `.../v2/local/search/keyword.json`.
  `x` = longitude, `y` = latitude.
