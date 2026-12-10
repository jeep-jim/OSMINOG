# Mouse65 — isolated AppKit sampler evidence

Date: 2026-12-10, Asia/Krasnoyarsk. This note records diagnosis, not release acceptance or a product fix. Production sampler source is a47785217ea47e6eed45077920563384b0c00981; Source49 a2ad1a85c0f88794b55380ee954dfb46ddbd0f29 leaves that code unchanged.

## Original installed failure

[Source48 run48449382238/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48449382238) failed notebook acceptance: one real Escape delivered a cancelled callback and the request/cache/weak references were released, while the visible ColorSampler helper remained for the existing 15-second bound. The original PNG shows the circle. The original failure is preserved; successful callback delivery alone does not establish disappearance or release acceptance.

Original notebook artifact16356559431:15106146 bytes, SHA256048ed8219d558585ccc5eaf35eb27d1697c3078cea98748024fbcad935819f48.

## Independent AppKit host

[Run48454767412/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48454767412), diagnostic commit02aa2dca4c4f538bc28154a37e55fdd32be34999, used four isolated macOS26.7.2/build25G332 runners. The exact Source48 header/cache was compiled into a small AppKit host without Electron, DOM restoration or Mouse title-chrome code. Existing permissions were checked without requesting or changing them. One native input and the original visible-helper gate were retained.

Three combinations (frameless14/0ms, frameless14/50ms, titled32783/0ms) completed all four selection/cancellation actions. Titled32783/nominal50ms failed at dark cancellation: a genuine cancelled callback and released references were observed, but helper PID1485/window37 remained visible. Actual Escape interval was53.979ms. Before/failed PNGs are byte-identical:10120 bytes, SHA2562b5dd57a7d4f61969747f3eac3ecafab86f44ef1aeaa798cbba43dfb692c6b95. Failure ZIP artifact16357648180:174434 bytes, SHA256de0524881bc4f5eb2a3c0eddbce2b826a2e821baf27e500c0a735ecbe1e73597.

Thus neither changing window style nor adding a key interval is an established remedy. This reproduces the failure without the Mouse renderer, but still includes Mouse's sampler ownership/completion path.

## Public ownership control and limits

[Run48455867234/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48455867234), commit5d1f28878f454bc6b81bb8cc7c28de28ddf65272, compared the current path with plain public AppKit ownership from [WebKit platformPickColorFromScreen](https://chromium.googlesource.com/external/github.com/WebKit/webkit/+/03c2777325c25eba032e6adf5e4fc7b889848abf/Source/WebKit/UIProcess/Inspector/mac/WebInspectorUIProxyMac.mm). The reference compiles the production cache/header and NAPI adapter out; a local sampler is released after show returns, without capturing it in the callback. Each isolated job used titled32783, nominal50ms Escape and at most three four-action cycles, stopping at the first failure.

Both arms completed12/12 original actions with actual colors/cancellations and disappearance within the existing bound. Current ZIP16359355479:324532 bytes/SHA2563066bb0d79abbfc068ba9e8a5d4496941abb043405d0579bf48b37059b87d254. Reference ZIP16358639551:295642 bytes/SHA256df90ece96ae55e7a4885ea8790987a260392fd24d66005c0668cf68d0192b990.

These results do not establish the cause, a failure rate or superiority of the reference path. Callback timing differs as well as ownership. No sampler product change or weaker acceptance predicate is justified by this control. The earlier failed current run remains a failure. No helper was killed or privately manipulated, and no extra cancellation click/Escape was substituted.

All original ZIP sizes/digests/CRC, inner inventories, source/run bindings, native event records and PNGs were checked. Native source acceptance and the existing publisher remain required. Diagnostic branches do not publish or modify update channels. The first diagnostic run48454522137 stopped at a compile-time NSNumber literal error; it never exercised native sampling and was fixed by the single-character successor commit.
