"""Review original installed63 glass draw timings and compositor captures."""
import hashlib
import math
import re
import xml.etree.ElementTree as ET


def need(ok, reason):
    if not ok:
        raise ValueError("Mouse63 glass motion: " + reason)


def integer(value):
    return type(value) is int


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def percentile(values, proportion):
    return sorted(values)[max(0, math.ceil(len(values) * proportion) - 1)]


def verify_motion(proof, read_file, decode_png):
    need(type(proof) is dict and proof.get("schema") == "mouse-home63-glass-motion/v1"
         and proof.get("fixture") is True and proof.get("physicalPhoneVerified") is False
         and proof.get("passed") is True, "complete scoped installed proof required")
    cases = proof.get("cases")
    need(type(cases) is list and [row.get("theme") for row in cases] == ["light", "dark"],
         "both real app themes are required")
    captures, observed = [], []
    seen = set()
    for case in cases:
        need(case.get("passed") is True, "a failed observed interval must remain failed")
        start, end = case.get("startedAtNanos"), case.get("endedAtNanos")
        need(integer(start) and integer(end) and start > 0 and 4_000_000_000 <= end - start <= 10_000_000_000,
             "bounded original monotonic observation interval required")
        samples = case.get("samples")
        need(type(samples) is list and 40 <= len(samples) <= 480,
             "actual displayed samples must exceed the retired 5Hz sampler")
        previous = None
        ages, intervals, signatures = [], [], set()
        for sample in samples:
            keys = ("sequence", "sampledAtNanos", "readyAtNanos", "drawnAtNanos", "pixels", "signature")
            need(type(sample) is dict and all(integer(sample.get(k)) for k in keys), "raw numeric draw sample required")
            sampled, ready, drawn = (sample[k] for k in ("sampledAtNanos", "readyAtNanos", "drawnAtNanos"))
            need(sample["sequence"] > 0 and start <= sampled <= ready <= drawn <= end
                 and 0 < sample["pixels"] <= 384 * 192, "copy/ready/draw order or bounded area differs")
            if previous is not None:
                need(previous["sequence"] < sample["sequence"]
                     and previous["readyAtNanos"] <= sampled
                     and previous["drawnAtNanos"] < drawn,
                     "frames must be newly copied, ordered and drawn without an accumulating queue")
                intervals.append((drawn - previous["drawnAtNanos"]) / 1_000_000)
            ages.append((drawn - sampled) / 1_000_000)
            signatures.add(sample["signature"])
            previous = sample
        need(samples[0]["drawnAtNanos"] - start <= 600_000_000
             and end - samples[-1]["drawnAtNanos"] <= 600_000_000,
             "the observed samples must cover the whole motion interval")
        p90_interval, p90_age = percentile(intervals, .90), percentile(ages, .90)
        need(len(signatures) >= 12 and p90_interval <= 120 and p90_age <= 120,
             "moving real page samples must reach glass promptly on this AVD")
        need(number(case.get("p90DrawIntervalMs")) and abs(case["p90DrawIntervalMs"] - p90_interval) < 1e-6
             and number(case.get("p90SampleAgeMs")) and abs(case["p90SampleAgeMs"] - p90_age) < 1e-6,
             "reported percentiles must be computed from all original draw samples")
        before, after = case.get("sourceBefore"), case.get("sourceAfter")
        for row in (before, after):
            need(type(row) is dict and integer(row.get("frame")) and row["frame"] > 0
                 and number(row.get("scroll")) and number(row.get("pageTimeMs"))
                 and integer(row.get("receivedAtNanos")), "original local page motion observations required")
        need(after["frame"] > before["frame"] + 20 and after["scroll"] - before["scroll"] > 40
             and after["pageTimeMs"] > before["pageTimeMs"]
             and start - 1_000_000_000 <= before["receivedAtNanos"] <= end
             and start <= after["receivedAtNanos"] <= end + 1_000_000_000
             and after["receivedAtNanos"] > before["receivedAtNanos"],
             "the actual page must animate and respond to the native swipe during this interval")
        capture = case.get("capture")
        need(type(capture) is dict, "original PNG and hierarchy required")
        raw = {}
        for kind in ("png", "xml"):
            item = capture.get(kind)
            expected_name = "home63-motion-" + case["theme"] + "." + kind
            need(type(item) is dict and item.get("file") == expected_name
                 and expected_name not in seen, "exact unique capture name required")
            seen.add(expected_name)
            data = read_file(expected_name)
            need(isinstance(data, bytes) and 0 < len(data) <= (16 * 1024**2 if kind == "png" else 512 * 1024),
                 "bounded original capture bytes required")
            digest = hashlib.sha256(data).hexdigest()
            need(integer(item.get("size")) and item["size"] == len(data) and item.get("sha256") == digest,
                 "capture bytes differ from the observed file binding")
            raw[kind] = data
            captures.append({"file": expected_name, "size": len(data), "sha256": digest})
        image = decode_png(raw["png"])
        width, height = image["width"], image["height"]
        need(capture.get("width") == width and capture.get("height") == height
             and 100 <= width <= 8192 and 200 <= height <= 8192, "actual compositor dimensions required")
        bounds = capture.get("glassBounds")
        need(type(bounds) is list and len(bounds) == 4 and all(integer(x) for x in bounds),
             "observed glass rectangle required")
        left, top, right, bottom = bounds
        need(0 <= left < right <= width and 0 <= top < bottom <= height
             and right - left >= 30 and bottom - top >= 12, "glass must be a visible screen region")
        tree = ET.fromstring(raw["xml"])
        matches = [node for node in tree.iter("node")
                   if node.attrib.get("resource-id", "").split(":id/")[-1] == "home_glass_backdrop"]
        need(len(matches) == 1, "capture must contain the actual unique native glass capsule")
        numbers = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", matches[0].attrib.get("bounds", ""))
        need(numbers is not None and list(map(int, numbers.groups())) == bounds,
             "reported glass bounds must match the original hierarchy")
        pixels = image["data"]
        chromatic = 0
        for yp in (15, 22, 30):
            y = top + (bottom - top) * yp // 100
            for xp in (15, 25, 35, 45, 55, 65, 75):
                x = left + (right - left) * xp // 100
                rgb = pixels[(y * width + x) * 4:(y * width + x) * 4 + 3]
                if max(rgb) - min(rgb) >= 25:
                    chromatic += 1
        need(chromatic >= 6, "original glass pixels must contain the colored moving page, not an opaque placeholder")
        observed.append({"theme": case["theme"], "displayedSamples": len(samples),
                         "distinctSamples": len(signatures), "p90DrawIntervalMs": p90_interval,
                         "p90SampleAgeMs": p90_age, "chromaticGlassSamples": chromatic})
    guards = proof.get("guards")
    need(type(guards) is list and [row.get("guard") for row in guards] == ["overview", "secure", "private"],
         "all retained capture boundaries are required")
    for guard in guards:
        need(integer(guard.get("before")) and guard["before"] > 0
             and integer(guard.get("after")) and guard["after"] == guard["before"]
             and integer(guard.get("elapsedMs")) and 500 <= guard["elapsedMs"] <= 5000,
             "hidden, protected and private intervals must publish no captured page frames")
    return {"schema": "mouse-home63-glass-motion-review/v1", "passed": True,
            "fixture": True, "physicalPhoneVerified": False, "cases": observed, "captures": captures}
