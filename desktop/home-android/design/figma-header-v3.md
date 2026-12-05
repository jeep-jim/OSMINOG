# Mouse3(1).fig — actual source changes

Source: `/workspace/scratch/87c5f2f2ab2d/upload/Mouse3(1).fig`, 3,239,947 bytes, SHA-256 `a7af805b8359851624eed941281a9d68e4b1ec8dfbc45aea552d1768d7c0a5ad`. Export timestamp in the archive: `2026-12-05T11:07:12.801Z`. All archive members read with valid CRC. The embedded thumbnail was inspected.

The embedded Kiwi schema has 675 definitions and matches Mouse2(1).fig. The entire 154,947-byte message was decoded: 428 nodes. Re-encoding and decoding preserves the structured message; original wire-byte equality is not asserted. Five room-background nodes were replaced with five new nodes. Nine shared nodes have changes after ignoring edit metadata and replacing blob indexes with hashes of their actual content. All 19 embedded raster images remain byte-identical.

## Coordinates

Use the actual Home background, node `2001:4`, as the origin: absolute bounds `[84,182,1080,2354]`. Values below are Figma units relative to this background, **not Android dp**. For a Home width `W`, proportional units scale by `W / 1080`.

| Element | Local GUID | Old X,Y,W,H | New X,Y,W,H |
|---|---|---|---|
| Burrow | 2001:31 | 496,185,90,65 | **496,205,90,65** |
| Home label | 2001:194 | 515,139,53,29 | **515,160,53,29** |
| Capsule | 2006:4 | 53,251,976,120 | **53,271,976,120** |
| Line center start | 2004:2 | 53.5,250.5 | **53.5,270.5** |
| First grid tile | 2001:164 | 53,439,300,350 | **Unchanged** |
| Flash icon | 2001:232 | 303,139,78,78 | **Unchanged** |
| Remote icon | 2001:236 | 700,139,78,78 | **Unchanged** |
| Light icon | 2001:234 | 900,139,78,78 | **Unchanged** |

The common capsule and burrow move down 20 units while the other header tools and grid stay in place. The Home label moves down 21 units; its bottom is 189 and the burrow starts at 205, making their gap 16 units. The burrow base at 270 still meets the one-unit line at 270.5 and capsule top at 271. The capsule's bottom is now 391, so the gap to the first empty tile is **48 units instead of 68**. The two populated first-row frame backgrounds start at 436, unchanged, giving a 45-unit gap there.

## Room backgrounds

| Room | Old GUID → new GUID | New X,Y,W,H | Old fill → new fill |
|---|---|---|---|
| 1 | 2001:173 → 2032:9 | 103,291,80,80 | white20% → **white10%** |
| 2 | 2001:175 → 2032:11 | 302,291,80,80 | white20% → **white10%** |
| 3, selected | 2001:174 → 2032:12 | 452,291,180,80 | white50% → **white10%** |
| 4 | 2001:177 → 2032:13 | 701,291,80,80 | white20% → **white10%** |
| 5 | 2001:178 → 2032:14 | 896,291,80,80 | white20% → **white10%** |

All five new room backgrounds have a 30-unit corner radius and the **same GLASS effect as the common capsule**. Unlike the prior version, every room background now stores that effect. Rooms 2/3/4 also move one unit right relative to their prior background; room label X values remain unchanged.

Room label nodes `2001:179/181/182/183/184` move down 20 units to Y=317. Their sizes, Inter Bold 24, colours and text remain unchanged. The selected caption stays darker than the unselected digits; selection is no longer represented by the former 50% white fill in this source.

The unchanged legacy background `2001:176` remains visible in the source at `[701,299,80,80]`, white20%, behind the new room-4 background. The extractor reports it literally and does not infer the author's intent or add a second interactive room.

## GLASS and line

**Later owner override, 2026-12-05:** the supplied `image(20261205-140630).webp` selects outer capsule `2006:4` at absolute `[137,453,976,120]` and shows **40 for all four corner radii**. Android uses `40 * W / 1080` for both clipping and its glass material. The five inner room backgrounds retain their 30-unit radii. This instruction supersedes only the outer radius; the original FIG extraction below and in JSON remains unchanged. [Screenshot binding](../../../docs/desktop/evidence/mouse661-room-capsule-radius40.json).

The original FIG capsule records white `0.10000000149011612`, radius60, width976 and height120. Its recorded GLASS effect is unchanged; the five new room backgrounds copy it exactly:

| Effect property | Value |
|---|---|
| offset | 0,4 |
| radius | 4 |
| spread | 0 |
| colour | RGBA(0,0,0,0.25) |
| secondaryColour | RGBA(1,1,1,0) |
| refractionRadius | 25 |
| specularAngle | -45 |
| specularIntensity | 0.800000011920929 |
| bevelSize | 1 |
| chromaticAberration | 0.5 |
| reflectionDistance | 0 |
| refractionIntensity | 0.800000011920929 |

Neither capsule nor new room backgrounds store explicit `strokePaints`. Stored weight1/INSIDE fields do not establish an authored white outline.

The one-unit round-cap line retains the original four stops: transparent white at0; opaque `#AFA4AE` at `0.44711488485336304` and `0.5480773448944092`; transparent white at1. Its width975, paint transform, and tiny stored rotation are unchanged. Only Y moves down20.

The capsule's vector network data was regenerated: normalizedSize changes from the old1076×2104 to976×120, while its actual displayed976×120 size and filled path stay unchanged. Scaling must use the actual node size, not the old normalizedSize.

## Source evidence

Exact structured values: [figma-header-v3.json](figma-header-v3.json). Archive hashes, decoder consumption and member checksums: [extraction provenance](../../../docs/desktop/evidence/mouse661-figma-header-v3-extraction.json). The source extraction workspace is `/tmp/mouse3-87c5f2f2ab2d`, where `unpack-fig.py`, `decode-canvas.cjs`, then `extract-spec.py` reproduce the measurements from the supplied source. The decoder uses the already fetched Kiwi package at `/tmp/android61-analysis/new-header/design/tooling/package/kiwi.js` and the retained Mouse2 baseline. Raw editor metadata is not copied into the repository.

These are source measurements. They do not establish pixel-equivalent Figma/Android GLASS shaders, Android native rendering acceptance, or remote Figma MCP node identity.
