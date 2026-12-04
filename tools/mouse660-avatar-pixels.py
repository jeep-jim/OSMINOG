#!/usr/bin/env python3
"""Recompute installed avatar paint evidence from unmodified PNG bytes.

The algorithm is shared with desktop/mouse-660-avatar-pixels.cjs.  It compares
near-opaque canonical pixels, not DOM claims or a generated reference capture.
Only Python's standard library is needed on the source and publisher hosts.
"""
from __future__ import annotations

import binascii
import hashlib
import math
import re
import struct
import zlib


LIMITS = {'schema': 1, 'algorithm': 'opaque-bilinear-v1', 'grid': 64,
          'minAlpha': 250, 'radius': 0.45, 'minSamples': 512,
          'maxMeanAbsoluteError': 8, 'maxP95MaxChannelError': 20}
METRICS = ('sampleCount', 'nonOpaqueSamples', 'absoluteRgbErrorSum', 'p95MaxChannelError', 'accepted')


def need(value, message):
    if not value:
        raise ValueError('Mouse avatar paint: ' + message)


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def decode_png(raw):
    """Decode bounded noninterlaced RGB8/RGBA8 PNGs, checking every CRC/filter."""
    need(isinstance(raw, bytes) and 8 < len(raw) <= 16 * 1024**2
         and raw[:8] == b'\x89PNG\r\n\x1a\n', 'bounded complete PNG required')
    at, header, compressed, ended = 8, None, [], False
    while at < len(raw):
        need(at + 12 <= len(raw), 'truncated PNG chunk')
        length = struct.unpack('>I', raw[at:at + 4])[0]
        end = at + length + 12
        need(end <= len(raw), 'truncated PNG payload')
        kind, chunk = raw[at + 4:at + 8], raw[at + 8:at + 8 + length]
        need(binascii.crc32(kind + chunk) & 0xffffffff == struct.unpack('>I', raw[at + 8 + length:end])[0],
             'PNG CRC differs')
        need(header is not None or kind == b'IHDR', 'PNG must start with IHDR')
        if kind == b'IHDR':
            need(header is None and length == 13, 'ambiguous PNG header')
            width, height, depth, color, compression, filtering, interlace = struct.unpack('>IIBBBBB', chunk)
            channels = {2: 3, 6: 4}.get(color)
            need(channels and depth == 8 and compression == filtering == interlace == 0
                 and 1 <= width <= 8192 and 1 <= height <= 8192 and width * height * 4 <= 64 * 1024**2,
                 'unsupported PNG format')
            header = width, height, channels
        elif kind == b'IDAT':
            compressed.append(chunk)
        elif kind == b'IEND':
            need(length == 0 and end == len(raw), 'invalid PNG end')
            ended = True
            break
        else:
            need(kind != b'tRNS' and (kind == b'PLTE' or kind[0] & 32), 'unsupported PNG critical chunk')
        at = end
    need(ended and header and compressed, 'incomplete PNG')
    width, height, channels = header
    stride, expected = width * channels, (width * channels + 1) * height
    inflater = zlib.decompressobj()
    try:
        inflated = inflater.decompress(b''.join(compressed), expected + 1)
    except zlib.error as error:
        raise ValueError('Mouse avatar paint: invalid PNG deflate stream') from error
    need(len(inflated) == expected and inflater.eof and not inflater.unused_data and not inflater.unconsumed_tail,
         'invalid PNG deflate length')
    rows = bytearray(stride * height)
    for y in range(height):
        start, row = y * (stride + 1), y * stride
        filter_type = inflated[start]
        need(filter_type <= 4, 'invalid PNG row filter')
        for x in range(stride):
            a = rows[row + x - channels] if x >= channels else 0
            b = rows[row + x - stride] if y else 0
            c = rows[row + x - stride - channels] if y and x >= channels else 0
            predictor = 0
            if filter_type == 1:
                predictor = a
            elif filter_type == 2:
                predictor = b
            elif filter_type == 3:
                predictor = (a + b) // 2
            elif filter_type == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                predictor = a if pa <= pb and pa <= pc else b if pb <= pc else c
            rows[row + x] = (inflated[start + 1 + x] + predictor) & 255
    if channels == 4:
        data = bytes(rows)
    else:
        rgba = bytearray(width * height * 4)
        for index in range(width * height):
            rgba[index * 4:index * 4 + 3] = rows[index * 3:index * 3 + 3]
            rgba[index * 4 + 3] = 255
        data = bytes(rgba)
    return {'width': width, 'height': height, 'channels': channels, 'data': data}


def geometry(capture, rect, viewport):
    need(isinstance(rect, dict) and set(rect) == {'x', 'y', 'width', 'height'}
         and isinstance(viewport, dict) and set(viewport) == {'width', 'height'}
         and all(finite(value) for value in (*rect.values(), *viewport.values())), 'finite exact DOM geometry required')
    need(all(1 <= viewport[key] <= 8192 for key in ('width', 'height'))
         and rect['width'] == rect['height'] and rect['width'] >= 64
         and rect['x'] >= 0 and rect['y'] >= 0
         and rect['x'] + rect['width'] <= viewport['width']
         and rect['y'] + rect['height'] <= viewport['height'], 'preview rectangle is outside its actual viewport')
    sx, sy = capture['width'] / viewport['width'], capture['height'] / viewport['height']
    need(0.25 <= sx <= 4 and 0.25 <= sy <= 4
         and abs(sx - sy) <= 1 / min(viewport.values()), 'capture and viewport scales differ')
    return sx, sy


def measure(capture, canonical, rect, viewport):
    need(canonical['width'] == canonical['height'] == 256 and canonical.get('channels') == 4
         and len(canonical['data']) == 256 * 256 * 4, 'canonical 256px RGBA image required')
    need(len(capture['data']) == capture['width'] * capture['height'] * 4, 'complete capture pixels required')
    sx, sy = geometry(capture, rect, viewport)
    seen, errors, total, nonopaque = set(), [], 0, 0
    for gy in range(LIMITS['grid']):
        for gx in range(LIMITS['grid']):
            x = math.floor((rect['x'] + (gx + 0.5) * rect['width'] / LIMITS['grid']) * sx)
            y = math.floor((rect['y'] + (gy + 0.5) * rect['height'] / LIMITS['grid']) * sy)
            if (x, y) in seen:
                continue
            seen.add((x, y))
            need(0 <= x < capture['width'] and 0 <= y < capture['height'], 'sample outside capture')
            u, v = ((x + 0.5) / sx - rect['x']) / rect['width'], ((y + 0.5) / sy - rect['y']) / rect['height']
            if (u - 0.5)**2 + (v - 0.5)**2 >= LIMITS['radius']**2:
                continue
            fx, fy = u * canonical['width'] - 0.5, v * canonical['height'] - 0.5
            x0, y0 = math.floor(fx), math.floor(fy)
            if not (0 <= x0 < 255 and 0 <= y0 < 255):
                continue
            points = [((y0 + dy) * 256 + x0 + dx) * 4 for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1))]
            if any(canonical['data'][point + 3] < LIMITS['minAlpha'] for point in points):
                continue
            wx, wy = fx - x0, fy - y0
            actual = (y * capture['width'] + x) * 4
            nonopaque += capture['data'][actual + 3] != 255
            difference = []
            for channel in range(3):
                a, b, c, d = (canonical['data'][point + channel] for point in points)
                # Keep the specified four-term evaluation order identical to
                # the renderer matcher before rounding to an integer channel.
                predicted = math.floor(a * (1 - wx) * (1 - wy) + b * wx * (1 - wy)
                                       + c * (1 - wx) * wy + d * wx * wy + 0.5)
                difference.append(abs(capture['data'][actual + channel] - predicted))
            total += sum(difference)
            errors.append(max(difference))
    count = len(errors)
    p95 = sorted(errors)[math.ceil(0.95 * count) - 1] if count else 255
    return {'sampleCount': count, 'nonOpaqueSamples': nonopaque, 'absoluteRgbErrorSum': total,
            'p95MaxChannelError': p95,
            'accepted': count >= LIMITS['minSamples'] and nonopaque == 0
                        and total <= count * 3 * LIMITS['maxMeanAbsoluteError'] and p95 <= LIMITS['maxP95MaxChannelError']}


def receipt(capture, canonical, preset_id, canonical_sha, rect, viewport):
    need(isinstance(preset_id, str) and re.fullmatch(r'mouse-[mf]\d{2}-[a-z]+', preset_id)
         and isinstance(canonical_sha, str) and re.fullmatch(r'[a-f0-9]{64}', canonical_sha), 'canonical preset identity required')
    measured = measure(capture, canonical, rect, viewport)
    return {**LIMITS, 'presetId': preset_id, 'canonicalSha256': canonical_sha,
            'rect': dict(rect), 'viewport': dict(viewport),
            'capture': {'width': capture['width'], 'height': capture['height']},
            **measured}


def verify_paint(raw, canonical_raw, preset_id, canonical_sha, proof, rendered):
    need(isinstance(proof, dict) and isinstance(rendered, dict), 'actual capture paint proof required')
    need(hashlib.sha256(canonical_raw).hexdigest() == canonical_sha, 'canonical asset bytes differ')
    expected = receipt(decode_png(raw), decode_png(canonical_raw), preset_id, canonical_sha,
                       rendered.get('previewRect'), rendered.get('viewport'))
    need(proof == expected and all(type(proof.get(key)) is int for key in
         ('schema', 'grid', 'minAlpha', 'minSamples', 'maxMeanAbsoluteError', 'maxP95MaxChannelError', *METRICS[:-1]))
         and type(proof.get('accepted')) is bool, 'paint proof differs from the raw capture and canonical pixels')
    need(expected['accepted'], 'captured preview does not paint the selected canonical avatar')
    return expected


def verify_readiness(value, paint):
    need(isinstance(value, dict) and type(value.get('schema')) is int and value.get('schema') == 1
         and type(value.get('budgetMs')) is int and value.get('budgetMs') == 15000
         and value.get('clock') == 'Date.now milliseconds',
         'original bounded capture deadline required')
    start, deadline, completed = (value.get(key) for key in ('startedAt', 'deadlineAt', 'completedAt'))
    need(all(finite(x) for x in (start, deadline, completed)) and 0 <= start <= completed < deadline
         and abs(deadline - start - 15000) <= 0.000001, 'capture outlived its original deadline')
    attempts, dropped, observations = (value.get(key) for key in ('attempts', 'dropped', 'observations'))
    need(type(attempts) is int and 1 <= attempts <= 10000 and type(dropped) is int and dropped >= 0
         and isinstance(observations, list) and 1 <= len(observations) <= 32
         and len(observations) + dropped == attempts, 'bounded capture observation count differs')
    previous_sequence, previous_end = 0, start
    for index, row in enumerate(observations):
        need(isinstance(row, dict) and type(row.get('sequence')) is int
             and previous_sequence < row['sequence'] <= attempts, 'capture observation order differs')
        before, after = row.get('captureStartedAt'), row.get('captureEndedAt')
        need(finite(before) and finite(after) and previous_end <= before <= after <= completed,
             'capture timing differs from its bounded observation')
        need(all(type(row.get(key)) is int and row[key] >= 0 for key in METRICS[:-1])
             and row['sampleCount'] <= 4096 and row['nonOpaqueSamples'] <= row['sampleCount']
             and row['p95MaxChannelError'] <= 255 and row['absoluteRgbErrorSum'] <= row['sampleCount'] * 3 * 255
             and type(row.get('accepted')) is bool and type(row.get('stable')) is bool, 'capture observation metrics invalid')
        acceptable = row['stable'] and row['sampleCount'] >= 512 and row['nonOpaqueSamples'] == 0 and row['absoluteRgbErrorSum'] <= row['sampleCount'] * 3 * 8 and row['p95MaxChannelError'] <= 20
        need(row['accepted'] is acceptable and (index == len(observations) - 1 or not acceptable),
             'capture observation accepted a mismatching or previously accepted frame')
        previous_sequence, previous_end = row['sequence'], after
    need(previous_sequence == attempts and observations[-1]['accepted'] is True
         and all(observations[-1][key] == paint[key] for key in METRICS), 'final observation is not the verified saved PNG')

