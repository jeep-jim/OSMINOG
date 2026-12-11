import Foundation
import AppKit
import CryptoKit

func check(_ value: Bool, _ reason: String) throws {
    if !value { throw NSError(domain: "MouseSystemIcon", code: 1, userInfo: [NSLocalizedDescriptionKey: reason]) }
}
func digest(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
func write(_ data: Data, _ name: String, _ directory: URL) throws -> [String: Any] {
    try data.write(to: directory.appendingPathComponent(name), options: .atomic)
    return ["file": name, "bytes": data.count, "sha256": digest(data)]
}
func render(_ image: NSImage, _ size: Int, _ name: String, _ directory: URL) throws -> [String: Any] {
    guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bitmapFormat: [], bytesPerRow: size * 4, bitsPerPixel: 32),
        let context = NSGraphicsContext(bitmapImageRep: bitmap) else {
        throw NSError(domain: "MouseSystemIcon", code: 1, userInfo: [NSLocalizedDescriptionKey: "Cannot render native icon"])
    }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    image.draw(in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy, fraction: 1,
               respectFlipped: false, hints: nil)
    context.flushGraphics()
    NSGraphicsContext.restoreGraphicsState()
    guard let pixels = bitmap.bitmapData, let png = bitmap.representation(using: .png, properties: [:]) else {
        throw NSError(domain: "MouseSystemIcon", code: 1, userInfo: [NSLocalizedDescriptionKey: "Native icon is empty"])
    }
    // Quartz bitmap drawing supports premultiplied RGBA. Preserve the reader's
    // straight-RGBA contract in a separate copy; do not alter the native image
    // or the bitmap from which AppKit encoded the observation PNG.
    var straight = Data(bytes: pixels, count: size * size * 4)
    straight.withUnsafeMutableBytes { storage in
        let rgba = storage.bindMemory(to: UInt8.self)
        for i in stride(from: 0, to: rgba.count, by: 4) {
            let alpha = Int(rgba[i + 3])
            for component in 0..<3 {
                rgba[i + component] = alpha == 0 ? 0 : UInt8(min(255, (Int(rgba[i + component]) * 255 + alpha / 2) / alpha))
            }
        }
    }
    return ["size": size, "rgba": try write(straight, name + ".rgba", directory),
            "png": try write(png, name + ".png", directory)]
}

do {
    let a = CommandLine.arguments
    try check(a.count == 6, "Usage: observer application.app pid output-directory prefix output.json")
    let application = URL(fileURLWithPath: a[1]).standardizedFileURL
    let directory = URL(fileURLWithPath: a[3]).standardizedFileURL
    let prefix = a[4], output = URL(fileURLWithPath: a[5])
    try check(prefix.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil, "Invalid evidence prefix")
    guard let pid = Int32(a[2]), pid > 0, let running = NSRunningApplication(processIdentifier: pid),
          let main = Bundle(url: application), let info = main.infoDictionary else {
        throw NSError(domain: "MouseSystemIcon", code: 1, userInfo: [NSLocalizedDescriptionKey: "Installed running app is missing"])
    }
    let appID = "com.osminog.desktop.preview", icon = "MouseSystem-v66.icns"
    try check(running.bundleURL?.standardizedFileURL == application && running.bundleIdentifier == appID && !running.isTerminated,
              "Observed PID belongs to another application")
    try check(main.bundleIdentifier == appID && info["CFBundleShortVersionString"] as? String == "6.0.66", "Installed identity differs")
    try check(info["CFBundleIconFile"] as? String == icon, "Installed system icon filename differs")
    let referenceURL = application.appendingPathComponent("Contents/Resources/" + icon)
    let referenceBytes = try Data(contentsOf: referenceURL)
    let oldResource = try Data(contentsOf: application.appendingPathComponent("Contents/Resources/icon.icns"))
    try check(referenceBytes == oldResource, "Main system icon differs from the canonical packaged icon")
    guard let reference = NSImage(contentsOf: referenceURL), let processIcon = running.icon else {
        throw NSError(domain: "MouseSystemIcon", code: 1, userInfo: [NSLocalizedDescriptionKey: "System running icon is missing"])
    }
    let helpers: [(String, String, String)] = [
        ("main", "", ""),
        ("helper", "Contents/Frameworks/Mouse Browser Helper.app", ".helper"),
        ("renderer", "Contents/Frameworks/Mouse Browser Helper (Renderer).app", ".helper.Renderer"),
        ("gpu", "Contents/Frameworks/Mouse Browser Helper (GPU).app", ".helper.GPU"),
        ("plugin", "Contents/Frameworks/Mouse Browser Helper (Plugin).app", ".helper.Plugin")
    ]
    var bundles: [[String: Any]] = [], references: [[String: Any]] = [], images: [[String: Any]] = []
    for size in [16, 32, 128] { references.append(try render(reference, size, prefix + "-reference-\(size)", directory)) }
    for (name, relative, suffix) in helpers {
        let url = relative.isEmpty ? application : application.appendingPathComponent(relative)
        guard let bundle = Bundle(url: url), let values = bundle.infoDictionary else {
            throw NSError(domain: "MouseSystemIcon", code: 1, userInfo: [NSLocalizedDescriptionKey: "Helper bundle is missing"])
        }
        try check(bundle.bundleIdentifier == appID + suffix && values["CFBundleIconFile"] as? String == icon, "Helper icon/identity differs: " + name)
        let bytes = try Data(contentsOf: url.appendingPathComponent("Contents/Resources/" + icon))
        try check(bytes == referenceBytes, "Helper artwork differs: " + name)
        bundles.append(["name": name, "relativePath": relative, "bundleId": bundle.bundleIdentifier!, "iconFile": icon, "bytes": bytes.count, "sha256": digest(bytes)])
        let actual = NSWorkspace.shared.icon(forFile: url.path)
        for size in [16, 32, 128] {
            var row = try render(actual, size, prefix + "-workspace-" + name + "-\(size)", directory)
            row["kind"] = "workspace"; row["bundle"] = name; images.append(row)
        }
    }
    for size in [16, 32, 128] {
        var row = try render(processIcon, size, prefix + "-running-\(size)", directory)
        row["kind"] = "running"; row["bundle"] = "main"; images.append(row)
    }
    let result: [String: Any] = ["schema": 1, "ok": true, "readOnly": true, "method": "NSWorkspace.iconForFile+NSRunningApplication.icon",
        "pid": pid, "application": application.path, "bundleId": appID, "version": "6.0.66", "iconFile": icon,
        "observedAt": Date().timeIntervalSince1970 * 1000, "bundles": bundles, "references": references, "images": images]
    try JSONSerialization.data(withJSONObject: result, options: [.prettyPrinted, .sortedKeys]).write(to: output, options: .atomic)
} catch {
    fputs("Mouse system icon observation failed: \(error)\n", stderr)
    exit(1)
}
