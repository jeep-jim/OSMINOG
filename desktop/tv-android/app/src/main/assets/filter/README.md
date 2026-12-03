# Mouse TV bundled filtering

Mouse TV uses a native Java matcher in `WebViewClient.shouldInterceptRequest`.
It uses the same unmodified EasyList and RU AdList snapshots as Mouse Android,
but it is **not equivalent to the Gecko extension or a full ABP/uBlock engine**.
The implementation has no runtime library dependency and does not download rules,
execute filter-supplied code, proxy traffic, rewrite responses, or modify DRM.

## Bundled inputs and attribution

| File | Source | Distribution license |
| --- | --- | --- |
| `easylist.txt` | EasyList authors, https://easylist.to/ ; https://easylist-downloads.adblockplus.org/easylist.txt | CC BY-SA 3.0 Unported; included `CC-BY-SA-3.0.txt` |
| `ruadlist.txt` | RU AdList authors and contributors named in its header, including Akuma / DemonSat; https://forums.lanik.us/viewforum.php?f=102 ; https://easylist-downloads.adblockplus.org/ruadlist.txt | CC BY 3.0 Unported; included `CC-BY-3.0.txt` |
| `public-suffixes.txt` | ICANN + PRIVATE data decoded from Mouse Android's pinned tldts/tldts-core bundle; upstream https://publicsuffix.org/list/public_suffix_list.dat | MPL 2.0, https://mozilla.org/MPL/2.0/ ; notice retained in the file |
| `tldts-LICENSE`, `tldts-core-LICENSE` | Notices for the existing bundle from which suffix data is decoded | MIT notices retained |

Original subscription headers, attribution, and text are preserved. The chosen
EasyList license is documented at https://easylist.to/pages/licence.html .
`list-manifest.json` retains exact subscription versions, timestamps, byte counts,
and SHA-256 values. `provenance.json` records the input matcher hash, pinned tool
versions, generated suffix count, and checksums of distributed inputs. The
suffix representation is modified by decoding, sorting, deduplication, and ASCII
normalization; it is the bundled snapshot, not a freshly downloaded PSL.

The lists total 3,198,099 uncompressed bytes. No subscription update is performed
in the TV MVP. Coverage changes require a new bundled release. The app checks
input sizes, SHA-256 values, UTF-8, subscription structure, suffix sanity, and a
minimum usable block count before announcing readiness. Missing/corrupt inputs
throw `IOException`; the caller must display failure instead of claiming active
protection. These local integrity checks are not a remote signature scheme.

## Supported network subset

- HTTP and HTTPS **subresources**. Main-frame navigation is always allowed.
- Literal URL patterns with `*`, separator `^`, URL anchors `|`, DNS-label host
  anchors `||`, and optional `match-case`. Host and five-character literal-token
  indexes avoid scanning every rule for each request. Maximum URL length is
  8,192 characters; maximum rule length is 1,024 characters and 12 wildcards.
- `@@` allow rules take precedence over matching blocks. `$document` exceptions
  disable filtering for the supplied top page. Cosmetic-only exceptions never
  become network allow rules.
- `$domain=` includes/excludes use the supplied top-page host and DNS boundaries.
- `$third-party` / `$~third-party` use a registrable domain computed with the
  bundled ICANN **and private** public suffix snapshot, including wildcard and
  exception rules. No last-two-label approximation is used.
- Positive/negative standard ABP resource-type options, and `badfilter` for
  canonical network rules. Unknown/unsupported blocking modifiers drop the whole
  rule. Unsupported modifiers on an otherwise valid network exception are
  relaxed conservatively, following the existing Mouse parser: an exception can
  permit more requests but cannot create a new block.

Request type comes from `Sec-Fetch-Dest` where exposed; clear `Accept` headers
provide a fallback. A URL filename is never used to guess type. `Sec-Fetch-Dest:
empty` remains unknown because the API cannot distinguish fetch/XHR safely.
For unknown types, **all type-constrained block rules are skipped**, including
negative type rules. Type conditions on exceptions are relaxed in this case.
Untyped network rules still work. This deliberately favors site functionality
over aggressive blocking when WebView lacks evidence.

## Cosmetics and settings

Only ordinary **domain-scoped** `##` CSS hiding and matching `#@#` selector
exceptions are included. Generic hiding, scriptlets, procedural selectors,
extended CSS actions, response/content rewriting and HTML filtering are omitted.
`elemhide`/`specifichide` exceptions suppress scoped cosmetics. The caller injects
CSS into the top document via a style element's `textContent`; it must serialize
the string safely. Output is capped at 48 KiB of UTF-16 characters and uses one
declaration per selector. Selectors unsupported by an older WebView are ignored
by that WebView. Iframe cosmetics are not provided by this integration.

`FilterEngine` owns `mouse_tv_filter` preferences. Settings publish an immutable
snapshot to request workers. The enabled toggle and up to 500 site exemptions
apply to both network rules and cosmetics. An exemption applies to the **exact
normalized top-page host**, not all its subdomains or a requested resource's
host. Only enabled state and explicit exempt hostnames are persisted; the module
does not persist visited URLs, request histories or browsing counters.

## Platform limits and integration contract

Construct `FilterEngine(Context)` on a background executor and publish it only
after construction succeeds. Pass each request URL, the currently active top
page URL, a conservative type, and `isForMainFrame()` to `shouldBlock`. Unknown
or invalid page context must be an empty string; do not reuse a previous site's
exemption during navigation. Invalid/opaque, credential-bearing, overlong and
non-HTTP(S) request URLs are allowed. Host normalization uses Java IDN and strict
DNS syntax rather than claiming complete WHATWG URL equivalence.
Lossy Unicode IDN round-trips are rejected so Java's older IDN mapping cannot
merge a modern Unicode hostname with a different site's exemption; ordinary
ASCII punycode hostnames are supported.

WebView supplies no trustworthy full frame-initiator chain to this adapter.
Domain/party conditions therefore use the top page and can differ for cross-site
iframes from Gecko's initiator-aware decisions. The interception callback does
not expose every type of browser traffic, including all redirect hops, WebSocket
frames, blob URLs, or requests handled by service workers. The app does not add
a service-worker proxy. Ads inserted inside a video stream, unlisted trackers,
DRM restrictions, and every platform's video playback cannot be promised away.
These two subscriptions are not a claim of comprehensive tracking protection.

Android reference for callback scope:
https://developer.android.com/reference/android/webkit/WebViewClient#shouldInterceptRequest(android.webkit.WebView,android.webkit.WebResourceRequest)

## Reproduction and tests

Run from repository root:

```sh
node desktop/tv-android/tools/generate-filter-assets.cjs
node desktop/tv-android/tools/generate-filter-assets.cjs --check
```

Generation is offline and verifies the pinned source matcher and original list
manifest. `--check` performs no writes and fails if generated bytes differ. A
changed tldts bundle layout fails generation and requires review of the decoder.

`:app:testDebugUnitTest` runs the production matcher tests. They cover host and
URL boundaries, separators, exception precedence, document versus cosmetic
exceptions, `badfilter`, domain/type/party conditions, private/wildcard suffixes,
malformed inputs, exact site exemptions, toggles and concurrent request workers.
The same tests can run through the test class's standalone `main` when only a
Java compiler and JUnit annotation jar are available. Tests also load the actual
bundled subscriptions, not a mock matching implementation.

Deterministic local HTTP fixture, with the page and resource on the same
`127.0.0.1` origin:

- Blocked: `/ads/!rotator/mouse-tv-test.png` (typed image or unknown type).
- Allowed by a real list exception:
  `/wp-content/plugins/blockalyzer-adblock-counter/ads/!rotator/mouse-tv-test.png`
  (typed image, same first-party origin).
- Ordinary control: `/ordinary-content.png` is allowed.

The Android instrumentation suite should verify that the blocked fixture never
reaches the local HTTP server while protection is enabled, and reaches it after
the protection toggle is disabled. Unit tests alone do not prove TV/WebView
integration or video-site compatibility.
