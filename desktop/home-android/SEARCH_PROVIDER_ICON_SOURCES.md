# Android search-provider artwork

`SearchEngineIcon(providerId, contentDescription, modifier)` identifies the actual
search provider in the address control and the provider picker. All twelve known
IDs use original provider artwork. The monochrome Search icon is reserved for an
unknown ID.

The images are bundled with the app. Displaying a provider does not contact an
icon service or the provider. Known marks use `Image`, no color filter, and
`ContentScale.Fit`. Android62 draws no backing, clipping shape or inner padding around a mark.
Provider-owned circular artwork remains original. The caller owns the surrounding
touch target, optional picker container and selected-state indicator. The actual image has
the test tag `search_icon_${providerId}`.

## Android62 transparency update

The original transparent [DuckDuckGo 256px PNG](https://duckduckgo.com/assets/icons/meta/DDG-icon_256x256.png)
and [Ecosia favicon](https://www.ecosia.org/favicon.ico) were fetched directly
with HTTP200. They replace only the opaque152px/180px variants in Android resources.
The PNG bytes are copied unchanged; the largest48px ICO frame is decoded without
resize, recolor or crop, and its RGBA bytes match. Both source files are retained.
[All12 current resource bindings](../../docs/desktop/evidence/mouse662-search-provider-icons.json)
record these replacements and transparent corners. The original61 manifest and
source files below remain as history. Android native rendering is checked separately.

## Original61 primary sources

These files were downloaded directly from the provider or a CDN referenced by
its official page on 5 December 2026. The full response identities, exact URLs,
file sizes, SHA-256 hashes, original formats and transformations are recorded in
[`mouse661-search-provider-icons.json`](../../docs/desktop/evidence/mouse661-search-provider-icons.json).
The downloaded source bytes are retained in [`artwork/search-provider-icons`](artwork/search-provider-icons).

| Provider ID | Original source | Android artwork |
|---|---|---|
| `google` | [Google's versioned G SVG](https://fonts.gstatic.com/s/i/productlogos/googleg/v6/24px.svg) | Existing `home_google.xml`, 24-unit vector |
| `yandex` | [Yandex's 192 px favicon](https://yastatic.net/s3/home-static/_/f0/f0597b6727cc67dceebc4e3a87caf571.png), declared by [ya.ru](https://ya.ru/) | Original 192 × 192 PNG |
| `duckduckgo` | [DuckDuckGo's 152 px icon](https://duckduckgo.com/static-assets/favicons/DDG-iOS-icon_152x152.png), declared by [DuckDuckGo](https://duckduckgo.com/) | Original 152 × 152 PNG |
| `bing` | [Microsoft Bing's blue-gradient b favicon](https://www.bing.com/sa/simg/favicon-2x.ico) | Original 32 × 32 ICO frame decoded to PNG |
| `baidu` | [Baidu's favicon](https://www.baidu.com/favicon.ico), declared by [Baidu](https://www.baidu.com/) | Original 64 × 64 ICO frame decoded to PNG |
| `naver` | [Naver's 96 px icon](https://s.pstatic.net/static/www/nFavicon96.png), declared by [Naver](https://www.naver.com/) | Original 96 × 96 PNG |
| `seznam` | [Seznam's 192 px favicon](https://d32-a.sdn.cz/d_32/c_static_qH_A/nPx0D3Tir8BjpuetojId6lA6/a751/media/img/seznam-icons/favicon-192x192.png), declared by [Seznam](https://www.seznam.cz/) | Original 192 × 192 PNG |
| `coccoc` | [Cốc Cốc Search's icon](https://coccoc.com/search-static/icon.ico), declared by [Cốc Cốc Search](https://coccoc.com/search) | Original 200 × 200 PNG; the source URL ends in `.ico` |
| `ecosia` | [Ecosia's icon](https://www.ecosia.org/static/icons/apple-touch-icon.png), declared by [Ecosia](https://www.ecosia.org/) | Original 180 × 180 PNG |
| `brave` | [Brave Search's 96 px favicon](https://cdn.search.brave.com/serp/v3/_app/immutable/assets/favicon-96x96.whEolsYu.png), declared by [Brave Search](https://search.brave.com/) | Original 96 × 96 PNG |
| `yahoo` | [Yahoo's favicon](https://www.yahoo.com/favicon.ico) | Original 48 × 48 PNG; the source URL ends in `.ico` |
| `yahoo-jp` | [Yahoo! JAPAN's favicon](https://s.yimg.jp/c/icon/s/bsc/2.0/favicon.ico) | Largest original ICO frame, 64 × 64, decoded to PNG |

## Fidelity and scope

PNG sources are copied byte-for-byte. For Bing, Baidu and Yahoo! JAPAN, the largest
embedded ICO frame is decoded at its original dimensions and saved as PNG; the
decoded RGBA pixels are compared byte-for-byte. There is no resampling,
recoloring, cropping or generated replacement artwork. The Google source was
downloaded again: its SHA-256 remains
`ed9087d76cdc6d1c53698f6068f79872e77e87c8d012c0cfdad13b05b6ccb37c`, and all four
visible paths and fills match the existing VectorDrawable. That is the official
flat `v6` artwork, not a claim that it is Google's newest gradient variant.

The Bing mark is the original blue-gradient **b**, rather than the magnifying
glass currently linked by the Bing homepage. Yahoo and Yahoo! JAPAN retain their
different original marks. The discovery and download limitations are stated in
the manifest; no authentication, challenge or regional access control was bypassed.

These brands and their artwork belong to their respective owners. They identify
the user's selected search destination; they do not identify Mouse, imply an
endorsement, or become part of the MingCute Apache-2.0 icon set. This source record
does not grant trademark rights or claim an open-source license for these marks.

Static asset checks do not establish Android native rendering results. The
source61 native checks must still verify the selected provider's actual image
and the surrounding controls in the app.
