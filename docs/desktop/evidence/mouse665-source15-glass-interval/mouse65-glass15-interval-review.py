#!/usr/bin/env python3
"""Independent equation replay; never installed or native acceptance."""
import hashlib
import json
import math
from pathlib import Path
import struct

def f32(value):
    return struct.unpack('<f', struct.pack('<f', value))[0]

def arm64_channel(p, a):
    # Pinned Skia default: float32 normalise, reciprocal, multiply, then NEON
    # vcvtnq_u32_f32 / nearest-even. Each f32 models a separate source operation.
    norm = f32(1 / 255)
    inverse = f32(1 / f32(a * norm))
    divided = f32(inverse * f32(p * norm))
    return round(f32(divided * 255))

def fast_channel(p, a):
    return int(min(255, f32(f32(p * f32(255 / a)) + .5)))

def inverse(c, a):
    return (2 * c * a + 255) // 510

rows, refusals, inverse_failures, halfup_refusals = [], [], [], []
for a in range(1, 256):
    for p in range(a + 1):
        for mode, encode in [('arm64-default', arm64_channel), ('fast-option', fast_channel)]:
            c = encode(p, a)
            restored = inverse(c, a)
            accepted = 2 * abs(c * a - 255 * restored) <= a
            rows.append([mode, a, p, c, restored, accepted])
            if restored != p:
                inverse_failures.append(rows[-1])
            if not accepted:
                refusals.append(rows[-1])
            if mode == 'arm64-default' and math.floor(restored * 255 / a + .5) != c:
                halfup_refusals.append(rows[-1])

receipt = {
    'schema': 1,
    'scope': 'Read-only exact pinned Skia encoder equation replay, not an ARM64 binary execution or installed acceptance',
    'skiaRevision': 'e8efd15f214a4d59b427f55f7769b6dbbb09bbcc',
    'sourceBlob': 'b643f3fee67b106e27113ab3f5debc8d8557cbd4',
    'source': 'https://github.com/google/skia/blob/e8efd15f214a4d59b427f55f7769b6dbbb09bbcc/src/opts/SkSwizzler_opts.inc',
    'sourceLines': {'defaultSelection': [44, 48], 'scalarArm64Round': [123, 125], 'neonConversion': [510, 559]},
    'domain': 'a=1..255, p=0..a; both default ARM64 and optional fast encoder equations',
    'inverse': 'p=(2*c*a+255)//510; exact integer nearest rounding of c*a/255',
    'representability': '2*abs(c*a-255*p)<=a; both tie directions allowed; for a=0 require all RGB bytes zero',
    'compared': len(rows),
    'inverseFailures': inverse_failures,
    'intervalRefusals': refusals,
    'halfUpCanonicalFalseRefusalsForDefault': len(halfup_refusals),
    'examples': halfup_refusals[:8],
    'impossibleExample': {'alpha': 128, 'channel': 1, 'restoredPremul': inverse(1,128), 'intervalAccepted': 2*abs(128-255*inverse(1,128))<=128},
    'allRowsSHA256': hashlib.sha256(json.dumps(rows,separators=(',', ':')).encode()).hexdigest(),
    'paintTolerance': 'No production observer or RGB/alpha paint tolerance modified by this analysis'
}
out = Path('/tmp/mouse65-glass15-interval-review.json')
out.write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps({'receipt': str(out), 'bytes': out.stat().st_size, 'sha256': hashlib.sha256(out.read_bytes()).hexdigest(), 'compared': len(rows), 'inverseFailures': len(inverse_failures), 'intervalRefusals': len(refusals), 'defaultHalfUpFalseRefusals': len(halfup_refusals)}))
