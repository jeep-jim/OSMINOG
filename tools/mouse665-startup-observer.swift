// CI-only, one-shot observation after the installed65 shell deadline fails.
// Compile before the scenario; --observe never compiles, asks for permission,
// changes focus, invokes AX actions, or queries a Keychain item/secret/ACL.
// Apple APIs: proc_pidinfo/proc_pidpath, CGWindowListCopyWindowInfo,
// AXIsProcessTrusted/AXUIElementCopyAttributeValue/AXUIElementSetMessagingTimeout,
// SecCodeCopyGuestWithAttributes/SecCodeCheckValidity, and Keychain selection only.
import Foundation
#if os(macOS)
import AppKit
import ApplicationServices
import Security
import CryptoKit
import Darwin
#elseif os(Linux)
import Glibc
#endif

let readBudgetSeconds: TimeInterval = 3
let maximumAXOperations = 320
let maximumAXNodes = 96
struct ObserveError: Error { let code: String }
func need(_ value: Bool, _ code: String) throws { if !value { throw ObserveError(code: code) } }
struct SystemOwnerSpec {
    let bundleID: String
    let bundlePath: String
    let executableName: String
    var executablePath: String { bundlePath + "/Contents/MacOS/" + executableName }
}
let systemOwnerSpecs = [
    SystemOwnerSpec(bundleID: "com.apple.SecurityAgent",
        bundlePath: "/System/Library/Frameworks/Security.framework/Versions/A/MachServices/SecurityAgent.bundle",
        executableName: "SecurityAgent"),
    SystemOwnerSpec(bundleID: "com.apple.UserNotificationCenter",
        bundlePath: "/System/Library/CoreServices/UserNotificationCenter.app",
        executableName: "UserNotificationCenter")
]
struct OwnerFact: Equatable {
    var pid: Int32
    var parentPID: Int32
    var uid: UInt32
    var realUID: UInt32
    var executable: String
    var startSeconds: UInt64
    var startMicroseconds: UInt64
}
func ownerAllowed(_ fact: OwnerFact, spec: SystemOwnerSpec, bundleID: String,
                  bundlePath: String, uid: UInt32, appleSignature: Bool) -> Bool {
    fact.pid > 1 && fact.uid == uid && fact.realUID == uid && fact.startSeconds > 0
        && fact.executable == spec.executablePath && bundleID == spec.bundleID
        && bundlePath == spec.bundlePath && appleSignature
}
func targetAllowed(_ fact: OwnerFact, pid: Int32, parent: Int32, executable: String, uid: UInt32) -> Bool {
    pid > 1 && fact.pid == pid && fact.parentPID == parent && fact.uid == uid
        && fact.realUID == uid && fact.executable == executable && fact.startSeconds > 0
}
func ciAllowed(_ env: [String: String], platform: String) -> Bool {
    platform == "macOS" && env["CI"] == "true" && env["GITHUB_ACTIONS"] == "true"
        && env["RUNNER_OS"] == "macOS"
}
func remainingTimeout(deadline: TimeInterval, now: TimeInterval) -> Float? {
    let remaining = deadline - now
    guard deadline.isFinite && now.isFinite && remaining.isFinite && remaining > 0 else { return nil }
    let value = Float(min(0.15, remaining))
    // AX timeout zero restores the unbounded/default timeout; never pass it.
    return value.isFinite && value > 0 ? value : nil
}
func allowedTextAttributes(role: String) -> [String] {
    switch role {
    case "AXWindow": return ["AXTitle"]
    case "AXStaticText": return ["AXValue", "AXTitle"]
    case "AXButton": return ["AXTitle", "AXDescription"]
    default: return []
    }
}
func inputRole(_ role: String) -> Bool { ["AXTextField", "AXTextArea", "AXComboBox"].contains(role) }
func mayReadAX(ownerVerified: Bool, trusted: Bool) -> Bool { ownerVerified && trusted }
func cleanLabel(_ value: String) -> String? {
    guard value.utf8.count <= 1024 else { return nil }
    let clean = value.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) || CharacterSet.whitespacesAndNewlines.contains($0) }
    let text = String(String.UnicodeScalarView(clean)).split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    return !text.isEmpty && text.utf8.count <= 512 ? text : nil
}
func referencesTarget(_ texts: [String], names: [String]) -> Bool {
    for text in texts {
        for name in names where !name.isEmpty {
            for pair in [("\"", "\""), ("“", "”"), ("‘", "’"), ("'", "'")] {
                if text.contains(pair.0 + name + pair.1) || text.contains(pair.0 + name + " Safe Storage" + pair.1) { return true }
            }
            if text == name || text == name + " Safe Storage" { return true }
        }
    }
    return false
}
final class ReadBudget {
    let started: TimeInterval
    let deadline: TimeInterval
    let clock: () -> TimeInterval
    var operations = 0
    var nodes = 0
    var labelBytes = 0
    init(clock: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime }) {
        self.clock = clock; started = clock(); deadline = started + readBudgetSeconds
    }
    func check() throws { try need(remainingTimeout(deadline: deadline, now: clock()) != nil, "read-budget-expired") }
    func nextAX() throws -> Float {
        try check(); try need(operations < maximumAXOperations, "ax-operation-limit"); operations += 1
        guard let value = remainingTimeout(deadline: deadline, now: clock()) else { throw ObserveError(code: "read-budget-expired") }
        return value
    }
    func nextNode() throws { try check(); try need(nodes < maximumAXNodes, "ax-node-limit"); nodes += 1 }
    func label(_ raw: String) throws -> String? {
        guard let value = cleanLabel(raw) else { return nil }
        try need(labelBytes + value.utf8.count <= 8192, "ax-label-budget")
        labelBytes += value.utf8.count; return value
    }
}

func selfTests() throws -> Int {
    var count = 0
    func check(_ value: Bool, _ name: String) throws { try need(value, "self-test-" + name); count += 1 }
    let spec = systemOwnerSpecs[0]
    let fact = OwnerFact(pid: 42, parentPID: 1, uid: 501, realUID: 501,
        executable: spec.executablePath, startSeconds: 123, startMicroseconds: 4)
    try check(ownerAllowed(fact, spec: spec, bundleID: spec.bundleID, bundlePath: spec.bundlePath, uid: 501, appleSignature: true), "exact-owner")
    for edit in ["path", "uid", "real-uid", "pid", "birth"] {
        var wrong = fact
        if edit == "path" { wrong.executable = "/tmp/SecurityAgent" }
        if edit == "uid" { wrong.uid = 502 }
        if edit == "real-uid" { wrong.realUID = 0 }
        if edit == "pid" { wrong.pid = 0 }
        if edit == "birth" { wrong.startSeconds = 0 }
        try check(!ownerAllowed(wrong, spec: spec, bundleID: spec.bundleID, bundlePath: spec.bundlePath, uid: 501, appleSignature: true), "foreign-" + edit)
    }
    try check(!ownerAllowed(fact, spec: spec, bundleID: "other", bundlePath: spec.bundlePath, uid: 501, appleSignature: true), "foreign-bundle")
    try check(!ownerAllowed(fact, spec: spec, bundleID: spec.bundleID, bundlePath: "/tmp/SecurityAgent.bundle", uid: 501, appleSignature: true), "foreign-bundle-path")
    try check(!ownerAllowed(fact, spec: spec, bundleID: spec.bundleID, bundlePath: spec.bundlePath, uid: 501, appleSignature: false), "untrusted-code")
    try check(targetAllowed(fact, pid: 42, parent: 1, executable: fact.executable, uid: 501), "target")
    try check(!targetAllowed(fact, pid: 43, parent: 1, executable: fact.executable, uid: 501), "foreign-target")
    try check(!targetAllowed(fact, pid: 42, parent: 2, executable: fact.executable, uid: 501), "foreign-parent")
    for role in ["AXTextField", "AXSecureTextField", "AXTextArea", "AXComboBox", "AXUnknown"] {
        try check(allowedTextAttributes(role: role).isEmpty, "no-field-value-" + role)
    }
    try check(allowedTextAttributes(role: "AXStaticText") == ["AXValue", "AXTitle"], "static-label-only")
    try check(mayReadAX(ownerVerified: true, trusted: true), "trusted-ax")
    try check(!mayReadAX(ownerVerified: true, trusted: false), "untrusted-no-ax")
    try check(!mayReadAX(ownerVerified: false, trusted: true), "foreign-no-ax")
    try check(remainingTimeout(deadline: 1, now: 1) == nil && remainingTimeout(deadline: 1, now: 2) == nil, "expired")
    for bad in [Double.infinity, -Double.infinity, Double.nan] {
        try check(remainingTimeout(deadline: bad, now: 0) == nil && remainingTimeout(deadline: 1, now: bad) == nil, "finite-budget")
    }
    try check(remainingTimeout(deadline: 1e-100, now: 0) == nil, "underflow-not-zero-timeout")
    var now: TimeInterval = 0
    let budget = ReadBudget(clock: { now })
    for _ in 0..<maximumAXOperations { _ = try budget.nextAX() }
    do { _ = try budget.nextAX(); throw ObserveError(code: "self-test-operation-limit") }
    catch let error as ObserveError { try check(error.code == "ax-operation-limit", "operation-limit") }
    now = 3
    do { try budget.check(); throw ObserveError(code: "self-test-deadline") }
    catch let error as ObserveError { try check(error.code == "read-budget-expired", "aggregate-deadline") }
    try check(referencesTarget(["“Mouse Browser” wants to access the keychain"], names: ["Mouse Browser"]), "own-name")
    try check(!referencesTarget(["“Other Mouse Browser” requests access"], names: ["Mouse Browser"]), "foreign-name")
    try check(cleanLabel(String(repeating: "x", count: 1025)) == nil && cleanLabel("one\n two\u{0000}") == "one two", "bounded-sanitized-label")
    try check(ciAllowed(["CI": "true", "GITHUB_ACTIONS": "true", "RUNNER_OS": "macOS"], platform: "macOS"), "ci")
    try check(!ciAllowed(["CI": "true"], platform: "macOS"), "not-normal-user-session")
    return count
}

var emittedBytes = 0
var emittedSnapshots = 0
func emit(_ report: [String: Any]) throws {
    let data = try JSONSerialization.data(withJSONObject: report, options: [.sortedKeys])
    try need(data.count <= 64 * 1024 && emittedBytes + data.count + 1 <= 256 * 1024 && emittedSnapshots < 16, "report-size-limit")
    FileHandle.standardOutput.write(data); FileHandle.standardOutput.write(Data([10]))
    emittedBytes += data.count + 1; emittedSnapshots += 1
}

#if os(macOS)
func canonical(_ path: String) -> String { URL(fileURLWithPath: path).resolvingSymlinksInPath().standardizedFileURL.path }
func hashText(_ value: String) -> String { SHA256.hash(data: Data(value.utf8)).map { String(format: "%02x", $0) }.joined() }
func kernelFact(_ pid: Int32, budget: ReadBudget) throws -> OwnerFact {
    try budget.check()
    var info = proc_bsdinfo()
    let size = MemoryLayout<proc_bsdinfo>.stride
    try need(proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, Int32(size)) == Int32(size), "kernel-process-unavailable")
    // sys/proc_info.h defines PROC_PIDPATHINFO_MAXSIZE as (4*MAXPATHLEN).
    // Swift does not import that expression macro; keep the SDK bound exactly.
    var bytes = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
    let length = bytes.withUnsafeMutableBytes { proc_pidpath(pid, $0.baseAddress, UInt32($0.count)) }
    try need(length > 0 && Int(length) < bytes.count && info.pbi_pid == UInt32(pid), "kernel-path-unavailable")
    try budget.check()
    return OwnerFact(pid: pid, parentPID: Int32(info.pbi_ppid), uid: info.pbi_uid, realUID: info.pbi_ruid,
        executable: canonical(String(cString: bytes)), startSeconds: info.pbi_start_tvsec, startMicroseconds: info.pbi_start_tvusec)
}
func appleCode(_ pid: Int32, spec: SystemOwnerSpec, budget: ReadBudget) throws -> Bool {
    try budget.check()
    var code: SecCode?, requirement: SecRequirement?
    let flags = SecCSFlags(rawValue: 0)
    let attributes = [kSecGuestAttributePid as String: NSNumber(value: pid)] as CFDictionary
    let found = SecCodeCopyGuestWithAttributes(nil, attributes, flags, &code)
    try budget.check()
    guard found == errSecSuccess, let code = code else { return false }
    let created = SecRequirementCreateWithString(("anchor apple and identifier \"" + spec.bundleID + "\"") as CFString, flags, &requirement)
    try budget.check()
    guard created == errSecSuccess, let requirement = requirement else { return false }
    let result = SecCodeCheckValidity(code, flags, requirement)
    try budget.check(); return result == errSecSuccess
}
func attribute(_ element: AXUIElement, _ name: String, budget: ReadBudget) throws -> CFTypeRef? {
    let timeout = try budget.nextAX()
    try need(AXUIElementSetMessagingTimeout(element, timeout) == .success, "ax-timeout-unavailable")
    var value: CFTypeRef?
    let status = AXUIElementCopyAttributeValue(element, name as CFString, &value)
    try budget.check()
    if status == .attributeUnsupported || status == .noValue { return nil }
    try need(status == .success, "ax-read-" + String(status.rawValue)); return value
}
func elementPID(_ element: AXUIElement, budget: ReadBudget) throws -> Int32 {
    _ = try budget.nextAX()
    var pid: pid_t = 0
    try need(AXUIElementGetPid(element, &pid) == .success, "ax-pid-unavailable")
    try budget.check(); return pid
}
func elementList(_ element: AXUIElement, _ name: String, limit: Int, budget: ReadBudget) throws -> [AXUIElement] {
    guard let value = try attribute(element, name, budget: budget) else { return [] }
    guard let list = value as? [AXUIElement] else { throw ObserveError(code: "ax-list-invalid") }
    try need(list.count <= limit, "ax-list-limit"); return list
}
func axBounds(_ window: AXUIElement, budget: ReadBudget) throws -> [String: Double]? {
    guard let origin = try attribute(window, "AXPosition", budget: budget), CFGetTypeID(origin) == AXValueGetTypeID(),
          let dimensions = try attribute(window, "AXSize", budget: budget), CFGetTypeID(dimensions) == AXValueGetTypeID() else { return nil }
    var point = CGPoint.zero; var size = CGSize.zero
    guard AXValueGetValue(origin as! AXValue, .cgPoint, &point), AXValueGetValue(dimensions as! AXValue, .cgSize, &size),
          point.x.isFinite && point.y.isFinite && size.width.isFinite && size.height.isFinite && size.width > 0 && size.height > 0 else { return nil }
    return ["x": point.x, "y": point.y, "width": size.width, "height": size.height]
}
func cgWindows(_ all: [[String: Any]], pid: Int32) throws -> [[String: Any]] {
    var result: [[String: Any]] = []
    for row in all where (row[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid {
        try need(result.count < 16, "cg-owner-window-limit")
        guard let number = row[kCGWindowNumber as String] as? NSNumber, let raw = row[kCGWindowBounds as String] as? [String: Any],
              let bounds = CGRect(dictionaryRepresentation: raw as CFDictionary), !bounds.isEmpty && !bounds.isNull && !bounds.isInfinite else { continue }
        result.append(["windowID": number.int64Value, "ownerPID": pid,
            "layer": (row[kCGWindowLayer as String] as? NSNumber)?.intValue ?? -1,
            "onScreen": (row[kCGWindowIsOnscreen as String] as? NSNumber)?.boolValue ?? false,
            "bounds": ["x": bounds.origin.x, "y": bounds.origin.y, "width": bounds.width, "height": bounds.height]])
    }
    return result
}
func readWindow(_ window: AXUIElement, owner: OwnerFact, targetNames: [String], budget: ReadBudget) throws -> [String: Any] {
    try need(try elementPID(window, budget: budget) == owner.pid, "ax-foreign-window")
    try need(try attribute(window, "AXRole", budget: budget) as? String == "AXWindow", "ax-not-window")
    let bounds = try axBounds(window, budget: budget)
    var texts: [String] = [], buttons: [String] = [], fieldsSkipped = 0
    var visited: [AXUIElement] = []
    func walk(_ element: AXUIElement, depth: Int) throws {
        try budget.nextNode(); try need(depth <= 7, "ax-depth-limit")
        try need(!visited.contains(where: { CFEqual($0, element) }), "ax-cycle")
        visited.append(element)
        try need(try elementPID(element, budget: budget) == owner.pid, "ax-foreign-element")
        let role = try attribute(element, "AXRole", budget: budget) as? String ?? ""
        if inputRole(role) || role == "AXSecureTextField" { fieldsSkipped += 1; return }
        for key in allowedTextAttributes(role: role) {
            if let raw = try attribute(element, key, budget: budget) as? String, let label = try budget.label(raw) {
                if role == "AXButton" { buttons.append(label) } else { texts.append(label) }
                break
            }
        }
        for child in try elementList(element, "AXChildren", limit: 64, budget: budget) { try walk(child, depth: depth + 1) }
    }
    try walk(window, depth: 0)
    let referenced = referencesTarget(texts, names: targetNames)
    var result: [String: Any] = ["ownerPID": owner.pid, "role": "AXWindow", "inputFieldsSkipped": fieldsSkipped,
        "readNodes": visited.count, "referencesTargetName": referenced, "requestPIDNotProvenByName": true,
        "textCount": texts.count, "buttonCount": buttons.count, "textRedacted": !referenced]
    if let bounds = bounds { result["bounds"] = bounds }
    // A system process can also display another application's prompt. Retain
    // its geometry/counts, but persist text only if it quotes this app's name.
    if referenced { result["texts"] = texts; result["buttons"] = buttons }
    return result
}
func keychainPath(_ keychain: SecKeychain, budget: ReadBudget) throws -> [String: Any] {
    try budget.check()
    var bytes = [CChar](repeating: 0, count: 4096); var length = UInt32(bytes.count)
    let status = SecKeychainGetPath(keychain, &length, &bytes)
    try budget.check(); try need(status == errSecSuccess && length > 0 && Int(length) < bytes.count, "keychain-path-unavailable")
    let value = String(cString: bytes), name = URL(fileURLWithPath: value).lastPathComponent
    try need(value.hasPrefix("/") && cleanLabel(name) == name, "keychain-path-invalid")
    // Hash the returned selection path without traversing or opening the file.
    return ["name": name, "pathSHA256": hashText(value)]
}
func selection(budget: ReadBudget) throws -> [String: Any] {
    try budget.check()
    var selected: SecKeychain?, list: CFArray?
    let defaultStatus = SecKeychainCopyDefault(&selected)
    try budget.check()
    var result: [String: Any] = ["defaultStatus": Int(defaultStatus), "readOnly": true]
    if defaultStatus == errSecSuccess, let selected = selected { result["default"] = try keychainPath(selected, budget: budget) }
    let searchStatus = SecKeychainCopySearchList(&list)
    try budget.check(); result["searchStatus"] = Int(searchStatus)
    if searchStatus == errSecSuccess, let keys = list as? [SecKeychain] {
        try need(keys.count <= 16, "keychain-search-limit")
        result["search"] = try keys.map { try keychainPath($0, budget: budget) }
    }
    result["status"] = "observed"; return result
}
func observe(_ args: [String], report: inout [String: Any]) throws {
    let env = ProcessInfo.processInfo.environment
    try need(ciAllowed(env, platform: "macOS") && getuid() > 0 && getuid() == geteuid(), "ci-session-required")
    let budget = ReadBudget()
    // Only this short-lived observer receives the alarm. A blocking Security
    // metadata call cannot consume the outer driver's five-second hard bound.
    signal(SIGALRM, SIG_DFL); alarm(UInt32(readBudgetSeconds))
    defer { alarm(0) }
    try need(args.count == 5 && args[0] == "--observe", "invalid-arguments")
    guard let pid = Int32(args[1]), let parent = Int32(args[2]), let uid = UInt32(args[3]) else { throw ObserveError(code: "invalid-process-arguments") }
    try need(parent == getppid() && uid == getuid(), "observer-parent-uid-differ")
    let executable = canonical(args[4]), runner = canonical(env["RUNNER_TEMP"] ?? "")
    try need(runner != "/" && executable.hasPrefix(runner + "/mouse665-signed-upgrade-")
        && executable.hasSuffix("/Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser"), "target-path-outside-owned-scenario")
    let first = try kernelFact(pid, budget: budget)
    try need(targetAllowed(first, pid: pid, parent: parent, executable: executable, uid: uid), "target-not-owned-child")
    let bundleURL = URL(fileURLWithPath: executable).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    guard let targetBundle = Bundle(url: bundleURL), targetBundle.bundleIdentifier == "com.osminog.desktop.preview" else { throw ObserveError(code: "target-bundle-differs") }
    report["target"] = ["pid": pid, "parentPID": parent, "uid": uid, "sameOwnedExecutable": true,
        "executableName": "Mouse Browser", "executablePathSHA256": hashText(executable),
        "startSeconds": first.startSeconds, "startMicroseconds": first.startMicroseconds]
    report["phase"] = "target-verified"; report["status"] = "observing"; try emit(report)
    try budget.check()
    let trusted = AXIsProcessTrusted(); report["axTrusted"] = trusted
    let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]
    try budget.check(); try need(all != nil && all!.count <= 1024, "cg-window-list-unavailable-or-limit")
    report["ownWindows"] = try cgWindows(all!, pid: pid)
    report["phase"] = "windowserver-observed"; try emit(report)
    var owners: [[String: Any]] = []
    let targetNames = Array(Set(["Mouse Browser", targetBundle.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "",
        targetBundle.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "",
        targetBundle.localizedInfoDictionary?["CFBundleDisplayName"] as? String ?? ""].filter { !$0.isEmpty && $0.utf8.count <= 80 }))
    for spec in systemOwnerSpecs {
        try budget.check()
        let applications = NSRunningApplication.runningApplications(withBundleIdentifier: spec.bundleID)
        try need(applications.count <= 4, "system-owner-list-limit")
        var candidates = Set(applications.map { $0.processIdentifier })
        // A framework-hosted SecurityAgent need not be listed by LaunchServices.
        // This untrusted name is only a candidate filter; kernel path, bundle,
        // same UID and Apple's dynamic code requirement are all required below.
        for row in all! where row[kCGWindowOwnerName as String] as? String == spec.executableName {
            if let candidate = row[kCGWindowOwnerPID as String] as? NSNumber { candidates.insert(candidate.int32Value) }
        }
        try need(candidates.count <= 4, "system-owner-candidate-limit")
        for candidate in candidates.sorted() {
            try budget.check()
            try need(owners.count < 4, "system-owner-total-limit")
            do {
                let fact = try kernelFact(candidate, budget: budget)
                guard fact.executable == spec.executablePath, let bundle = Bundle(path: spec.bundlePath),
                      canonical(bundle.bundleURL.path) == spec.bundlePath, bundle.bundleIdentifier == spec.bundleID,
                      canonical(bundle.executableURL?.path ?? "") == spec.executablePath else {
                    report["rejectedOwners"] = (report["rejectedOwners"] as? Int ?? 0) + 1; continue
                }
                let signature = try appleCode(candidate, spec: spec, budget: budget)
                guard ownerAllowed(fact, spec: spec, bundleID: bundle.bundleIdentifier ?? "", bundlePath: canonical(bundle.bundleURL.path), uid: uid, appleSignature: signature) else {
                    report["rejectedOwners"] = (report["rejectedOwners"] as? Int ?? 0) + 1; continue
                }
                var item: [String: Any] = ["pid": fact.pid, "uid": fact.uid, "bundleID": spec.bundleID,
                    "bundlePath": spec.bundlePath, "executable": spec.executablePath, "appleCodeVerified": true,
                    "startSeconds": fact.startSeconds, "startMicroseconds": fact.startMicroseconds,
                    "cgWindows": try cgWindows(all!, pid: fact.pid), "axStatus": trusted ? "not-read" : "untrusted-no-read"]
                owners.append(item); report["systemOwners"] = owners
                report["phase"] = "system-owner-verified"; try emit(report)
                if mayReadAX(ownerVerified: true, trusted: trusted) {
                    do {
                        let app = AXUIElementCreateApplication(fact.pid)
                        let windows = try elementList(app, "AXWindows", limit: 4, budget: budget)
                        var rows: [[String: Any]] = []
                        for window in windows { rows.append(try readWindow(window, owner: fact, targetNames: targetNames, budget: budget)) }
                        try need(try kernelFact(candidate, budget: budget) == fact, "system-owner-changed")
                        item["axStatus"] = "observed"; item["axWindows"] = rows
                    } catch let error as ObserveError { item["axStatus"] = "partial"; item["axError"] = error.code }
                }
                owners[owners.count - 1] = item
                report["systemOwners"] = owners; report["phase"] = "system-windows-observed"; try emit(report)
            } catch let error as ObserveError {
                report["ownerReadError"] = error.code
                if remainingTimeout(deadline: budget.deadline, now: budget.clock()) == nil { throw error }
            }
        }
    }
    report["systemOwners"] = owners
    try need(try kernelFact(pid, budget: budget) == first, "target-changed-during-observation")
    report["targetRevalidated"] = true; report["axOperations"] = budget.operations; report["axNodes"] = budget.nodes
    report["phase"] = "windows-complete"; report["elapsedMs"] = (budget.clock() - budget.started) * 1000
    // Preserve the useful UI result before contacting SecurityServer at all.
    report["keychainSelection"] = ["status": "not-read-yet"]; try emit(report)
    if budget.deadline - budget.clock() > 0.2 {
        do { report["keychainSelection"] = try selection(budget: budget) }
        catch let error as ObserveError { report["keychainSelection"] = ["status": "unavailable", "error": error.code] }
    } else { report["keychainSelection"] = ["status": "skipped-budget"] }
    try budget.check()
    try need(try kernelFact(pid, budget: budget) == first, "target-changed-after-selection")
    report["phase"] = "complete"; report["status"] = "observed"; report["elapsedMs"] = (budget.clock() - budget.started) * 1000
}
#endif

var report: [String: Any] = ["schema": 1, "kind": "mouse665-startup-observer", "diagnosticOnly": true,
    "readOnly": true, "readBudgetMs": 3000, "status": "not-run", "phase": "started",
    "startedAt": Int64(Date().timeIntervalSince1970 * 1000), "rejectedOwners": 0,
    "targetRevalidated": false, "systemOwners": []]
var code: Int32 = 0
do {
    let args = Array(CommandLine.arguments.dropFirst())
    if args == ["--self-test"] {
        report["selfTests"] = try selfTests(); report["status"] = "self-test-passed"
    } else {
        #if os(macOS)
        try observe(args, report: &report)
        #else
        throw ObserveError(code: "macos-only")
        #endif
    }
} catch let error as ObserveError { report["status"] = "incomplete"; report["error"] = error.code; code = 1 }
catch { report["status"] = "incomplete"; report["error"] = "observer-error"; code = 1 }
do { try emit(report) } catch { code = 1 }
exit(code)
