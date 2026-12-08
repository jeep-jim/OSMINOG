// Disposable Mac62 acceptance driver. Reveal one owned fixture in Finder and
// drag its actual native file item into the installed Mouse window. No AX/TCC
// permission request, synthetic DOM event, clipboard, or filesystem capability.
import Foundation
import AppKit
import ApplicationServices
import ImageIO
import Darwin

var driverDiagnostics: [String: Any] = ["stage": "starting"]
var stageMarkers = 0
func diagnosticStage(_ stage: String, _ values: [String: Any] = [:]) {
    driverDiagnostics["stage"] = stage
    for (key, value) in values { driverDiagnostics[key] = value }
    // A terminated child may never reach catch. Fixed, bounded stderr markers
    // preserve its last stage while stdout remains exactly one final JSON value.
    guard stageMarkers < 16 else { return }; stageMarkers += 1
    guard var bytes = try? JSONSerialization.data(withJSONObject: driverDiagnostics, options: [.sortedKeys]) else { return }
    if bytes.count > 4096 { bytes = (try? JSONSerialization.data(withJSONObject: ["stage": stage, "diagnosticsTruncated": true], options: [.sortedKeys])) ?? Data() }
    FileHandle.standardError.write(Data("MOUSE_662_DOCUMENT_DRIVER_STAGE ".utf8)); FileHandle.standardError.write(bytes); FileHandle.standardError.write(Data([10]))
}
struct DropError: LocalizedError { let message: String; var errorDescription: String? { message } }
func need(_ value: Bool, _ message: String) throws { if !value { throw DropError(message: message) } }
func pause(_ seconds: TimeInterval) { RunLoop.current.run(until: Date(timeIntervalSinceNow: seconds)) }
func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var result: CFTypeRef?; guard AXUIElementCopyAttributeValue(element, name as CFString, &result) == .success else { return nil }; return result
}
func text(_ element: AXUIElement, _ name: String) -> String { attribute(element, name) as? String ?? "" }
func elements(_ element: AXUIElement, _ name: String) -> [AXUIElement] { attribute(element, name) as? [AXUIElement] ?? [] }
func frame(_ element: AXUIElement) -> CGRect? {
    guard let p = attribute(element, kAXPositionAttribute), let s = attribute(element, kAXSizeAttribute),
          CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
    var point = CGPoint.zero, size = CGSize.zero
    guard AXValueGetValue(p as! AXValue, .cgPoint, &point), AXValueGetValue(s as! AXValue, .cgSize, &size),
          point.x.isFinite, point.y.isFinite, size.width > 3, size.height > 3 else { return nil }
    return CGRect(origin: point, size: size)
}
func rectangle(_ value: CGRect) -> [String: Double] { ["x": value.minX, "y": value.minY, "width": value.width, "height": value.height] }
func canonical(_ value: String) -> String { URL(fileURLWithPath: value).standardizedFileURL.resolvingSymlinksInPath().path }
func arguments() throws -> [String: String] {
    let list = Array(CommandLine.arguments.dropFirst()); try need(list.count == 10, "Five explicit driver arguments are required")
    var result: [String: String] = [:]
    for offset in stride(from: 0, to: list.count, by: 2) { try need(result[list[offset]] == nil, "Duplicate driver argument"); result[list[offset]] = list[offset + 1] }
    try need(Set(result.keys) == Set(["--file", "--target-pid", "--target-executable", "--target-x", "--target-y"]), "Unexpected driver argument")
    return result
}
func fileItem(_ window: AXUIElement, names: Set<String>, file: String, diagnostics: inout [String: Any]) -> (AXUIElement, CGRect, String)? {
    var queue: [(AXUIElement, Int)] = [(window, 0)], scanned = 0, matches = 0
    var sample: [[String: Any]] = []
    defer { diagnostics = ["scope": "owned-fixture-window", "scanned": scanned, "scanLimit": 800, "depthLimit": 16, "pending": queue.count, "matches": matches, "sampleLimit": 12, "sample": sample] }
    while !queue.isEmpty && scanned < 800 {
        let (item, depth) = queue.removeFirst(); scanned += 1
        let values = [text(item, kAXTitleAttribute), text(item, kAXValueAttribute), text(item, kAXDescriptionAttribute)]
        let fileURL = attribute(item, kAXURLAttribute) as? URL
        let name = values.first(where: { names.contains($0) }), urlMatch = fileURL?.path == file, matched = name != nil || urlMatch
        let bounds = matched ? frame(item) : nil, role = (matched || sample.count < 12) ? text(item, kAXRoleAttribute) : ""
        if matched { matches += 1 }
        if matched || sample.count < 12 {
            // Only this already selected fixture window is traversed. Unrelated
            // labels/URLs are never retained; names are limited to exact input matches.
            var row: [String: Any] = ["depth": depth, "role": String(role.prefix(64)), "hasText": values.contains(where: { !$0.isEmpty }), "hasURL": fileURL != nil, "nameMatch": name != nil, "urlMatch": urlMatch]
            if let name = name { row["fixtureName"] = String(name.prefix(256)) }
            if let bounds = bounds { row["bounds"] = rectangle(bounds) }
            if sample.count < 12 { sample.append(row) } else { sample[11] = row }
        }
        if matched, let bounds = bounds {
            if [kAXTextFieldRole, kAXStaticTextRole, kAXImageRole, kAXRowRole, kAXCellRole].contains(role) { return (item, bounds, values.first(where: { names.contains($0) }) ?? URL(fileURLWithPath: file).lastPathComponent) }
        }
        if depth < 16 { for child in elements(item, kAXChildrenAttribute) { queue.append((child, depth + 1)) } }
    }
    return nil
}
func run() throws -> [String: Any] {
    diagnosticStage("arguments")
    let env = ProcessInfo.processInfo.environment, args = try arguments()
    try need(env["CI"] == "true" && env["GITHUB_ACTIONS"] == "true" && env["RUNNER_OS"] == "macOS", "Runner-owned macOS fixture only")
    guard let profile = env["MOUSE_TEST_PROFILE"], let temporary = env["RUNNER_TEMP"], let fileArg = args["--file"],
          let pidValue = args["--target-pid"], let pid = Int32(pidValue), let executable = args["--target-executable"],
          let x = Double(args["--target-x"]!), let y = Double(args["--target-y"]!) else { throw DropError(message: "Incomplete fixture identity") }
    let file = canonical(fileArg), root = canonical(profile), temporaryRoot = canonical(temporary)
    diagnosticStage("fixture-identity", ["file": ["name": URL(fileURLWithPath: file).lastPathComponent], "target": ["pid": pid, "executable": executable, "x": x, "y": y]])
    try need(root.hasPrefix(temporaryRoot + "/") && file.hasPrefix(root + "/DropFiles-") && file == URL(fileURLWithPath: fileArg).standardizedFileURL.path, "File must be an unsymlinked fixture under this disposable profile")
    let fileURL = URL(fileURLWithPath: file), properties = try fileURL.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
    try need(properties.isRegularFile == true && properties.isSymbolicLink != true && (properties.fileSize ?? 0) > 0 && (properties.fileSize ?? 0) <= 32 * 1024 * 1024, "Bounded fixture file required")
    try need(["pdf", "docx", "xlsx", "png", "jpg", "tiff", "heic", "txt"].contains(fileURL.pathExtension.lowercased()) && pid == getppid() && x.isFinite && y.isFinite, "Unexpected fixture target")
    guard let target = NSRunningApplication(processIdentifier: pid), let targetExecutable = target.executableURL else { throw DropError(message: "Installed Mouse process is absent") }
    try need(target.bundleIdentifier == "com.osminog.desktop.preview" && canonical(targetExecutable.path) == canonical(executable), "Target executable identity differs")
    diagnosticStage("access-check")
    try need(AXIsProcessTrusted() && CGPreflightPostEventAccess(), "Existing AX and CGEvent access is required; this driver never grants it")
    _ = NSApplication.shared; NSApp.setActivationPolicy(.prohibited)
    diagnosticStage("reveal-request")
    NSWorkspace.shared.activateFileViewerSelecting([fileURL])
    let folder = fileURL.deletingLastPathComponent(), names = Set([fileURL.lastPathComponent, FileManager.default.displayName(atPath: file), fileURL.deletingPathExtension().lastPathComponent])
    let end = Date(timeIntervalSinceNow: 12); var finder: NSRunningApplication?, window: AXUIElement?
    diagnosticStage("finder-window")
    while Date() < end {
        finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first
        if let current = finder {
            try need(current.bundleURL?.path == "/System/Library/CoreServices/Finder.app", "Unexpected Finder owner")
            driverDiagnostics["finder"] = ["pid": current.processIdentifier, "bundleID": current.bundleIdentifier ?? ""]
            let app = AXUIElementCreateApplication(current.processIdentifier); AXUIElementSetMessagingTimeout(app, 0.5)
            window = elements(app, kAXWindowsAttribute).first(where: { item in
                let document = text(item, kAXDocumentAttribute), title = text(item, kAXTitleAttribute)
                return title == folder.lastPathComponent || URL(string: document)?.standardizedFileURL.path == folder.path
            })
            if window != nil { break }
        }
        pause(0.1)
    }
    guard let owner = finder, let sourceWindow = window, let original = frame(sourceWindow) else { throw DropError(message: "The owned Finder fixture window was not observed") }
    let display = CGDisplayBounds(CGMainDisplayID()); var position = CGPoint(x: display.minX + 12, y: display.minY + 40), size = CGSize(width: min(460, display.width - 100), height: min(520, display.height - 100))
    var finderReadback: [String: Any] = ["pid": owner.processIdentifier, "bundleID": owner.bundleIdentifier ?? "", "windowTitle": text(sourceWindow, kAXTitleAttribute), "originalBounds": rectangle(original), "requestedBounds": rectangle(CGRect(origin: position, size: size))]
    diagnosticStage("position-window", ["finder": finderReadback])
    guard let positionValue = AXValueCreate(.cgPoint, &position), let sizeValue = AXValueCreate(.cgSize, &size) else { throw DropError(message: "Cannot describe Finder bounds") }
    try need(AXUIElementSetAttributeValue(sourceWindow, kAXPositionAttribute as CFString, positionValue) == .success && AXUIElementSetAttributeValue(sourceWindow, kAXSizeAttribute as CFString, sizeValue) == .success, "Cannot position the owned Finder fixture window")
    defer {
        var point = original.origin, originalSize = original.size
        if let value = AXValueCreate(.cgPoint, &point) { AXUIElementSetAttributeValue(sourceWindow, kAXPositionAttribute as CFString, value) }
        if let value = AXValueCreate(.cgSize, &originalSize) { AXUIElementSetAttributeValue(sourceWindow, kAXSizeAttribute as CFString, value) }
    }
    let readyEnd = Date(timeIntervalSinceNow: 8); var item: (AXUIElement, CGRect, String)?, reportedItem = false
    if let bounds = frame(sourceWindow) { finderReadback["positionedBounds"] = rectangle(bounds) }
    diagnosticStage("finder-item", ["finder": finderReadback])
    while Date() < readyEnd {
        var scan: [String: Any] = [:]
        item = fileItem(sourceWindow, names: names, file: file, diagnostics: &scan)
        finderReadback["lastItemScan"] = scan; driverDiagnostics["finder"] = finderReadback
        if let observed = item {
            finderReadback["lastItemBounds"] = rectangle(observed.1); finderReadback["lastItemLabel"] = observed.2
            driverDiagnostics["finder"] = finderReadback
            if !reportedItem { diagnosticStage("finder-item-observed"); reportedItem = true }
        }
        if item != nil, NSWorkspace.shared.frontmostApplication?.processIdentifier == owner.processIdentifier { break }; pause(0.1)
    }
    guard let selected = item, let finderBounds = frame(sourceWindow) else { diagnosticStage("finder-item", ["finder": finderReadback]); throw DropError(message: "The exact Finder file item was not observed") }
    let from = CGPoint(x: selected.1.midX, y: selected.1.midY), to = CGPoint(x: x, y: y)
    let frontmost = NSWorkspace.shared.frontmostApplication?.processIdentifier
    finderReadback["bounds"] = rectangle(finderBounds); finderReadback["itemBounds"] = rectangle(selected.1)
    diagnosticStage("validate-destination", ["finder": finderReadback, "geometry": ["display": rectangle(display), "from": ["x": from.x, "y": from.y], "to": ["x": to.x, "y": to.y], "frontmostIsFinder": frontmost == owner.processIdentifier, "frontmostIsMouse": frontmost == pid, "sourceInsideFinder": finderBounds.contains(from), "destinationInsideDisplay": display.contains(to), "destinationOutsideFinder": !finderBounds.contains(to)]])
    try need(NSWorkspace.shared.frontmostApplication?.processIdentifier == owner.processIdentifier && finderBounds.contains(from) && display.contains(to) && !finderBounds.contains(to), "Finder source or uncovered Mouse destination is invalid")
    var down = false, posted = 0, last = from
    func post(_ type: CGEventType, _ point: CGPoint) throws {
        guard let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .left) else { throw DropError(message: "Cannot create a native pointer event") }
        event.setIntegerValueField(.mouseEventClickState, value: 1); event.post(tap: .cghidEventTap); posted += 1; last = point
        driverDiagnostics["input"] = ["posted": posted, "lastPostedType": type.rawValue, "lastPostedPoint": ["x": point.x, "y": point.y]]
    }
    defer { if down { try? post(.leftMouseUp, last) } }
    diagnosticStage("warp-pointer")
    try need(CGWarpMouseCursorPosition(from) == .success, "Cannot place the native pointer over the Finder file")
    diagnosticStage("drag-posting")
    try post(.mouseMoved, from); pause(0.08); try post(.leftMouseDown, from); down = true; pause(0.15)
    for step in 1...30 { let amount = Double(step) / 30; try post(.leftMouseDragged, CGPoint(x: from.x + (to.x - from.x) * amount, y: from.y + (to.y - from.y) * amount)); pause(0.025) }
    pause(0.15); try post(.leftMouseUp, to); down = false; pause(0.2)
    diagnosticStage("release-check")
    try need(!CGEventSource.buttonState(.combinedSessionState, button: .left), "Native drag did not release the mouse button")
    diagnosticStage("complete")
    return ["ok": true, "fixtureOnly": true, "source": "Finder", "file": ["name": fileURL.lastPathComponent, "size": properties.fileSize ?? 0],
            "target": ["pid": pid, "executable": executable, "x": x, "y": y],
            "finder": ["pid": owner.processIdentifier, "bundleID": owner.bundleIdentifier ?? "", "windowTitle": text(sourceWindow, kAXTitleAttribute), "label": selected.2, "role": text(selected.0, kAXRoleAttribute), "bounds": rectangle(finderBounds), "itemBounds": rectangle(selected.1)],
            "input": ["backend": "CGEvent", "posted": posted, "postAccess": true, "mouseReleased": true, "from": ["x": from.x, "y": from.y], "to": ["x": to.x, "y": to.y]]]
}
// Actual ImageIO-encoded fixtures, including HEIC/TIFF and EXIF orientation.
// This is test input generation only; the production decoder never writes files.
func makeImages(_ directoryArg: String) throws -> [String: Any] {
    diagnosticStage("image-fixture-identity")
    let env = ProcessInfo.processInfo.environment
    try need(env["CI"] == "true" && env["GITHUB_ACTIONS"] == "true" && env["RUNNER_OS"] == "macOS", "Runner-owned image fixture only")
    guard let profile = env["MOUSE_TEST_PROFILE"], let temporary = env["RUNNER_TEMP"] else { throw DropError(message: "Disposable profile is absent") }
    let directory = canonical(directoryArg), root = canonical(profile)
    try need(root.hasPrefix(canonical(temporary) + "/") && directory.hasPrefix(root + "/DropFiles-") && directory == URL(fileURLWithPath: directoryArg).standardizedFileURL.path, "Image fixtures must use their owned profile directory")
    let formats: [(String, String, Int, Int, Int)] = [("portrait.png", "public.png", 1080, 1920, 1), ("landscape.png", "public.png", 1920, 1080, 1), ("oriented.jpg", "public.jpeg", 1920, 1080, 6), ("portrait.tiff", "public.tiff", 1080, 1920, 1), ("portrait.heic", "public.heic", 1080, 1920, 1)]
    var records: [[String: Any]] = []
    for (name, format, width, height, orientation) in formats {
        diagnosticStage("image-fixture-encode", ["image": ["name": name, "format": format, "width": width, "height": height, "orientation": orientation]])
        var pixels = [UInt8](repeating: 255, count: width * height * 4)
        for y in 0..<height { for x in 0..<width { let at = (y * width + x) * 4; pixels[at] = UInt8(x * 255 / max(1, width - 1)); pixels[at + 1] = UInt8(y * 255 / max(1, height - 1)); pixels[at + 2] = ((x / 90 + y / 90) % 2 == 0) ? 72 : 205 } }
        guard let provider = CGDataProvider(data: Data(pixels) as CFData), let image = CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent) else { throw DropError(message: "Cannot create owned bitmap") }
        let data = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(data as CFMutableData, format as CFString, 1, nil) else { throw DropError(message: "ImageIO encoder unavailable for " + format) }
        let encodeOptions: [String: Any] = [kCGImagePropertyOrientation as String: orientation, kCGImageDestinationLossyCompressionQuality as String: 0.85]
        CGImageDestinationAddImage(destination, image, encodeOptions as CFDictionary)
        try need(CGImageDestinationFinalize(destination) && data.length > 0 && data.length <= 32 * 1024 * 1024, "Cannot encode bounded " + format)
        guard let source = CGImageSourceCreateWithData(data as CFData, nil), let metadata = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any] else { throw DropError(message: "Cannot read generated image header") }
        let readWidth = (metadata[kCGImagePropertyPixelWidth as String] as? NSNumber)?.intValue, readHeight = (metadata[kCGImagePropertyPixelHeight as String] as? NSNumber)?.intValue, readOrientation = (metadata[kCGImagePropertyOrientation as String] as? NSNumber)?.intValue ?? 1
        try need(readWidth == width && readHeight == height && readOrientation == orientation, "Generated image metadata differs")
        let output = URL(fileURLWithPath: directory).appendingPathComponent(name)
        try (data as Data).write(to: output, options: .withoutOverwriting); try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: output.path)
        records.append(["name": name, "format": format, "width": width, "height": height, "orientation": orientation, "size": data.length])
    }
    diagnosticStage("complete")
    return ["ok": true, "fixtureOnly": true, "generator": "ImageIO", "images": records]
}
do {
    let args = CommandLine.arguments
    let result = try (args.count == 3 && args[1] == "--make-images" ? makeImages(args[2]) : run()), bytes = try JSONSerialization.data(withJSONObject: result, options: [.sortedKeys]); FileHandle.standardOutput.write(bytes); FileHandle.standardOutput.write(Data([10]))
} catch {
    let value: [String: Any] = ["ok": false, "fixtureOnly": true, "error": error.localizedDescription, "diagnostics": driverDiagnostics]
    if let bytes = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) { FileHandle.standardOutput.write(bytes); FileHandle.standardOutput.write(Data([10])) }
    exit(1)
}
