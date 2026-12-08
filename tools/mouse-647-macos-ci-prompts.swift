// One-shot CI preflight for the runner-owned Local Network dialog observed in
// Mac run 46362386827. This is not part of Mouse and never grants permission.
// Usage: xcrun swift tools/mouse-647-macos-ci-prompts.swift --self-test
//        xcrun swift tools/mouse-647-macos-ci-prompts.swift --output receipt.json
//        xcrun swift tools/mouse-647-macos-ci-prompts.swift --python-loopback-fixture --output python-receipt.json
// Apple: AXIsProcessTrusted, AXUIElementSetMessagingTimeout, AXUIElementPerformAction.
// UserNotificationCenter AX host reference: github.com/johncassil/dontallow
// No observer, background agent, permission request, coordinate click or retry.
import Foundation
#if os(macOS)
import AppKit
import ApplicationServices
import Darwin
#elseif os(Linux)
import Glibc
#endif

let ownerBundleID = "com.apple.UserNotificationCenter"
let ownerBundlePath = "/System/Library/CoreServices/UserNotificationCenter.app"
let ownerExecutablePath = ownerBundlePath + "/Contents/MacOS/UserNotificationCenter"
let runnerAppName = "hosted-compute-"
let networkQuestion = "to find devices on local networks?"
let networkBody = "This will allow the app to discover, connect to, and collect data from devices on your networks."
let scanSeconds: TimeInterval = 3
let disappearanceSeconds: TimeInterval = 5

struct OwnerSnapshot {
    var bundleID: String
    var bundlePath: String
    var executablePath: String
    var pid: Int32
    var running: Bool
}
struct ButtonSnapshot {
    var role: String = "AXButton"
    var title: String
    var enabled: Bool = true
    var actions: [String] = ["AXPress"]
}
struct WindowSnapshot {
    var role: String = "AXWindow"
    var texts: [String]
    var buttons: [ButtonSnapshot]
}
struct PromptMatch {
    var app: String
    var denyIndex: Int
}
struct PreflightError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}
func require(_ value: Bool, _ message: String) throws {
    if !value { throw PreflightError(message: message) }
}
func normalized(_ value: String) -> String {
    value.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
}
func verifiedOwner(_ owner: OwnerSnapshot) -> Bool {
    owner.bundleID == ownerBundleID && owner.bundlePath == ownerBundlePath
        && owner.executablePath == ownerExecutablePath && owner.pid > 0 && owner.running
}
func ciAllowed(_ environment: [String: String], platform: String) -> Bool {
    environment["CI"] == "true" && environment["GITHUB_ACTIONS"] == "true"
        && environment["RUNNER_OS"] == "macOS" && platform == "macOS"
}
func messagingTimeout(deadline: TimeInterval, now: TimeInterval) -> Float? {
    let remaining = deadline - now
    guard remaining.isFinite && remaining > 0 else { return nil }
    let timeout = Float(min(0.2, remaining))
    // Apple defines zero as resetting the timeout to the process default.
    return timeout.isFinite && timeout > 0 ? timeout : nil
}
func checkedList<T>(_ items: [T]?, allowMissing: Bool, limit: Int) throws -> [T] {
    guard let items = items else {
        try require(allowMissing, "Required AX element array is unavailable")
        return []
    }
    try require(items.count <= limit, "AX element limit exceeded")
    return items
}
func appInQuestion(_ input: String, fixturePython: Bool = false) -> String? {
    let text = normalized(input)
    // An AX static text may expose the title alone or title and exact body.
    for pair in [("“", "”"), ("\"", "\"")] {
        let prefix = "Allow " + pair.0
        for ending in [pair.1 + " " + networkQuestion,
                       pair.1 + " " + networkQuestion + " " + networkBody] {
            guard text.hasPrefix(prefix), text.hasSuffix(ending),
                  text.count > prefix.count + ending.count else { continue }
            let app = String(text.dropFirst(prefix.count).dropLast(ending.count))
            if app == (fixturePython ? "Python" : runnerAppName) { return app }
        }
    }
    return nil
}
func matchPrompt(owner: OwnerSnapshot, window: WindowSnapshot, fixturePython: Bool = false) -> PromptMatch? {
    guard verifiedOwner(owner), window.role == "AXWindow", window.buttons.count == 2 else { return nil }
    var apps = Set<String>()
    for text in window.texts where normalized(text).contains(networkQuestion) {
        guard let app = appInQuestion(text, fixturePython: fixturePython) else { return nil }
        apps.insert(app)
    }
    guard apps.count == 1, let app = apps.first else { return nil }
    var deny: Int?, allow: Int?
    for (index, button) in window.buttons.enumerated() {
        guard button.role == "AXButton", button.enabled, button.actions.contains("AXPress") else { return nil }
        let title = button.title.replacingOccurrences(of: "’", with: "'")
        if title == "Don't Allow", deny == nil { deny = index }
        else if title == "Allow", allow == nil { allow = index }
        else { return nil }
    }
    guard let denyIndex = deny, allow != nil else { return nil }
    return PromptMatch(app: app, denyIndex: denyIndex)
}

func selfTests() throws -> Int {
    let owner = OwnerSnapshot(bundleID: ownerBundleID, bundlePath: ownerBundlePath,
                              executablePath: ownerExecutablePath, pid: 42, running: true)
    let buttons = [ButtonSnapshot(title: "Don’t Allow"), ButtonSnapshot(title: "Allow")]
    let question = "Allow “hosted-compute-” " + networkQuestion
    let fixture = WindowSnapshot(texts: [question, networkBody], buttons: buttons)
    var count = 0
    func check(_ condition: Bool, _ name: String) throws {
        try require(condition, "Self-test failed: " + name); count += 1
    }
    try check(matchPrompt(owner: owner, window: fixture)?.app == "hosted-compute-", "observed prompt")
    let pythonQuestion = "Allow “Python” " + networkQuestion
    let python = WindowSnapshot(texts: [pythonQuestion, networkBody], buttons: buttons)
    try check(matchPrompt(owner: owner, window: python) == nil, "Python is excluded without the explicit fixture option")
    try check(matchPrompt(owner: owner, window: fixture, fixturePython: true) == nil, "Python-only pass cannot act on the runner prompt again")
    try check(matchPrompt(owner: owner, window: python, fixturePython: true)?.app == "Python", "observed isolated fixture Python prompt")
    var pythonReversed = python; pythonReversed.buttons.reverse()
    try check(matchPrompt(owner: owner, window: pythonReversed, fixturePython: true)?.denyIndex == 1, "Python deny by label, never position")
    for title in ["Allow \"Python\" " + networkQuestion, "Allow\n“Python”\n" + networkQuestion, pythonQuestion + "\n" + networkBody] {
        try check(matchPrompt(owner: owner, window: WindowSnapshot(texts: [title], buttons: buttons), fixturePython: true) != nil,
                  "Python paired quotes and exact AX whitespace")
    }
    for app in ["Mouse", "python", "Python3", "Python.app", "other-Python", "Python 3.13", "Pуthon"] {
        try check(matchPrompt(owner: owner, window: WindowSnapshot(texts: ["Allow “" + app + "” " + networkQuestion], buttons: buttons), fixturePython: true) == nil,
                  "Python opt-in cannot act on another application")
    }
    var pythonSpoof = owner; pythonSpoof.executablePath = "/tmp/UserNotificationCenter"
    try check(matchPrompt(owner: pythonSpoof, window: python, fixturePython: true) == nil, "Python still requires the exact system owner")
    var pythonChanged = python; pythonChanged.buttons[0].enabled = false
    try check(matchPrompt(owner: owner, window: pythonChanged, fixturePython: true) == nil, "Python still requires an enabled deny action")
    pythonChanged = python; pythonChanged.texts.append(question)
    try check(matchPrompt(owner: owner, window: pythonChanged, fixturePython: true) == nil, "Python and runner titles in one window are ambiguous")
    for title in ["Allow \"hosted-compute-\" " + networkQuestion,
                  "Allow\n“hosted-compute-”\nto find devices on local networks?",
                  question + "\n" + networkBody] {
        try check(matchPrompt(owner: owner, window: WindowSnapshot(texts: [title], buttons: buttons)) != nil,
                  "paired quotes and AX whitespace")
    }
    var reversed = fixture; reversed.buttons.reverse()
    try check(matchPrompt(owner: owner, window: reversed)?.denyIndex == 1, "deny by label, not position")
    var ascii = fixture; ascii.buttons[0].title = "Don't Allow"
    try check(matchPrompt(owner: owner, window: ascii) != nil, "ASCII apostrophe")
    let badTitles = [
        "Allow “Mouse” " + networkQuestion,
        "Allow “other-hosted-compute-” " + networkQuestion,
        "Allow “hosted-compute-Abc-012” " + networkQuestion,
        "Allow “hosted-compute-evil.app” " + networkQuestion,
        "Allow “hosted-compute-evil/name” " + networkQuestion,
        "Allow “hosted-compute-a_b” " + networkQuestion,
        "Allow “hosted-compute-a b” " + networkQuestion,
        "Allow “hosted-compute-а” " + networkQuestion,
        "Allow “hosted-compute-\" " + networkQuestion,
        "Allow \"hosted-compute-” " + networkQuestion,
        "prefix " + question, question + " extra",
        "Allow “hosted-compute-” to access your microphone?",
        "Разрешить “hosted-compute-” доступ к локальной сети?",
        "Allow “hosted-compute-" + String(repeating: "a", count: 129) + "” " + networkQuestion
    ]
    for title in badTitles {
        try check(matchPrompt(owner: owner, window: WindowSnapshot(texts: [title], buttons: buttons)) == nil,
                  "unrecognized or non-owned title")
    }
    var conflicting = fixture
    conflicting.texts.append("Allow “Mouse” " + networkQuestion)
    try check(matchPrompt(owner: owner, window: conflicting) == nil, "conflicting title in same window")
    var wrongOwner = owner; wrongOwner.bundleID += ".fake"
    try check(matchPrompt(owner: wrongOwner, window: fixture) == nil, "spoofed owner bundle")
    wrongOwner = owner; wrongOwner.bundlePath = "/tmp/UserNotificationCenter.app"
    try check(matchPrompt(owner: wrongOwner, window: fixture) == nil, "non-system owner bundle path")
    wrongOwner = owner; wrongOwner.executablePath += ".fake"
    try check(matchPrompt(owner: wrongOwner, window: fixture) == nil, "wrong owner executable")
    wrongOwner = owner; wrongOwner.running = false
    try check(matchPrompt(owner: wrongOwner, window: fixture) == nil, "terminated owner")
    wrongOwner = owner; wrongOwner.pid = 0
    try check(matchPrompt(owner: wrongOwner, window: fixture) == nil, "invalid owner PID")
    var changed = fixture; changed.role = "AXGroup"
    try check(matchPrompt(owner: owner, window: changed) == nil, "not a window")
    changed = fixture; changed.texts = []
    try check(matchPrompt(owner: owner, window: changed) == nil, "no question")
    changed = fixture; changed.buttons.removeLast()
    try check(matchPrompt(owner: owner, window: changed) == nil, "missing allow button")
    changed = fixture; changed.buttons.append(ButtonSnapshot(title: "Cancel"))
    try check(matchPrompt(owner: owner, window: changed) == nil, "extra button")
    changed = fixture; changed.buttons[1] = changed.buttons[0]
    try check(matchPrompt(owner: owner, window: changed) == nil, "duplicate deny button")
    changed = fixture; changed.buttons[0].title = "Don't allow"
    try check(matchPrompt(owner: owner, window: changed) == nil, "button title case changed")
    for index in 0..<2 {
        changed = fixture; changed.buttons[index].enabled = false
        try check(matchPrompt(owner: owner, window: changed) == nil, "disabled button")
        changed = fixture; changed.buttons[index].role = "AXCheckBox"
        try check(matchPrompt(owner: owner, window: changed) == nil, "wrong button role")
        changed = fixture; changed.buttons[index].actions = []
        try check(matchPrompt(owner: owner, window: changed) == nil, "AXPress unavailable")
    }
    let environment = ["CI": "true", "GITHUB_ACTIONS": "true", "RUNNER_OS": "macOS"]
    try check(ciAllowed(environment, platform: "macOS"), "exact CI environment")
    for key in environment.keys {
        var missing = environment; missing.removeValue(forKey: key)
        try check(!ciAllowed(missing, platform: "macOS"), "missing CI guard")
        missing = environment; missing[key] = "false"
        try check(!ciAllowed(missing, platform: "macOS"), "false CI guard")
    }
    try check(!ciAllowed(environment, platform: "Linux"), "non-macOS platform")
    try check(messagingTimeout(deadline: 1, now: 0) == 0.2, "bounded AX timeout")
    try check(messagingTimeout(deadline: 1, now: 1) == nil, "expired timeout cannot reset default")
    try check(messagingTimeout(deadline: 1, now: 2) == nil, "negative remaining timeout")
    try check(messagingTimeout(deadline: .nan, now: 0) == nil, "non-finite timeout")
    try check(messagingTimeout(deadline: .leastNonzeroMagnitude, now: 0) == nil, "Float underflow cannot reset default")
    let empty: [Int] = try checkedList([], allowMissing: false, limit: 32)
    try check(empty.isEmpty, "actual empty window list")
    let absentChildren: [Int] = try checkedList(nil, allowMissing: true, limit: 256)
    try check(absentChildren.isEmpty, "optional children may be absent")
    var rejected = false
    do { let _: [Int] = try checkedList(nil, allowMissing: false, limit: 32) }
    catch { rejected = true }
    try check(rejected, "unavailable window list cannot prove disappearance")
    rejected = false
    do { let _: [Int] = try checkedList([1, 2], allowMissing: false, limit: 1) }
    catch { rejected = true }
    try check(rejected, "element array bound")
    return count
}

#if os(macOS)
func currentOwner(_ process: NSRunningApplication) -> OwnerSnapshot {
    OwnerSnapshot(bundleID: process.bundleIdentifier ?? "",
                  bundlePath: process.bundleURL?.resolvingSymlinksInPath().standardizedFileURL.path ?? "",
                  executablePath: process.executableURL?.resolvingSymlinksInPath().standardizedFileURL.path ?? "",
                  pid: process.processIdentifier, running: !process.isTerminated)
}
func beforeDeadline(_ deadline: TimeInterval) throws {
    try require(ProcessInfo.processInfo.systemUptime < deadline, "AX inspection deadline exceeded")
}
func boundedAX<T>(_ element: AXUIElement, deadline: TimeInterval, _ body: () throws -> T) throws -> T {
    try beforeDeadline(deadline)
    guard let seconds = messagingTimeout(deadline: deadline, now: ProcessInfo.processInfo.systemUptime) else {
        throw PreflightError(message: "AX inspection deadline exceeded before timeout setup")
    }
    let timeout = AXUIElementSetMessagingTimeout(element, seconds)
    try require(timeout == .success, "Cannot set bounded AX messaging timeout: \(timeout.rawValue)")
    let result = try body()
    try beforeDeadline(deadline)
    return result
}
func attribute(_ element: AXUIElement, _ name: String, deadline: TimeInterval) throws -> CFTypeRef? {
    try boundedAX(element, deadline: deadline) {
        var value: CFTypeRef?
        let status = AXUIElementCopyAttributeValue(element, name as CFString, &value)
        if status == .attributeUnsupported || status == .noValue { return nil }
        try require(status == .success, "AX attribute read failed: \(status.rawValue)")
        return value
    }
}
func elements(_ element: AXUIElement, _ name: String, limit: Int, allowMissing: Bool = false,
              deadline: TimeInterval) throws -> [AXUIElement] {
    guard let value = try attribute(element, name, deadline: deadline) else {
        return try checkedList(nil, allowMissing: allowMissing, limit: limit)
    }
    guard let items = value as? [AXUIElement] else { throw PreflightError(message: "AX element array is invalid") }
    return try checkedList(items, allowMissing: allowMissing, limit: limit)
}
func elementPID(_ element: AXUIElement, deadline: TimeInterval) throws -> Int32 {
    try boundedAX(element, deadline: deadline) {
        var pid: pid_t = 0
        let status = AXUIElementGetPid(element, &pid)
        try require(status == .success, "AX owner PID unavailable: \(status.rawValue)")
        return pid
    }
}
struct WindowReadback {
    var snapshot: WindowSnapshot
    var buttons: [AXUIElement]
}
func readWindow(_ window: AXUIElement, ownerPID: Int32, deadline: TimeInterval) throws -> WindowReadback {
    try require(try elementPID(window, deadline: deadline) == ownerPID, "AX window owner changed")
    let role = try attribute(window, kAXRoleAttribute, deadline: deadline) as? String ?? ""
    var result = WindowReadback(snapshot: WindowSnapshot(role: role, texts: [], buttons: []), buttons: [])
    var visited: [AXUIElement] = []
    func walk(_ element: AXUIElement, depth: Int) throws {
        try beforeDeadline(deadline)
        try require(depth <= 8 && visited.count < 256, "AX tree depth or node limit exceeded")
        try require(!visited.contains(where: { CFEqual($0, element) }), "AX tree contains a cycle")
        visited.append(element)
        let elementRole = try attribute(element, kAXRoleAttribute, deadline: deadline) as? String ?? ""
        // Unknown dialog controls are traversed structurally only. In
        // particular, never read a text-field or secure-field value.
        let textAttributes: [String]
        if elementRole == (kAXStaticTextRole as String) {
            textAttributes = [kAXTitleAttribute, kAXValueAttribute, kAXDescriptionAttribute]
        } else if elementRole == (kAXWindowRole as String) {
            textAttributes = [kAXTitleAttribute, kAXDescriptionAttribute]
        } else { textAttributes = [] }
        for key in textAttributes {
            if let value = try attribute(element, key, deadline: deadline) as? String, !value.isEmpty {
                try require(value.utf8.count <= 4096, "AX text limit exceeded")
                result.snapshot.texts.append(value)
            }
        }
        if elementRole == (kAXButtonRole as String) {
            let title = try attribute(element, kAXTitleAttribute, deadline: deadline) as? String ?? ""
            try require(title.utf8.count <= 128, "AX button title limit exceeded")
            let enabled = try attribute(element, kAXEnabledAttribute, deadline: deadline) as? Bool ?? false
            let actions: [String] = try boundedAX(element, deadline: deadline) {
                var names: CFArray?
                let status = AXUIElementCopyActionNames(element, &names)
                if status == .actionUnsupported || status == .noValue { return [] }
                try require(status == .success, "AX action read failed: \(status.rawValue)")
                let actions = names as? [String] ?? []
                try require(actions.count <= 16, "AX action list limit exceeded")
                return actions
            }
            result.snapshot.buttons.append(ButtonSnapshot(role: elementRole, title: title,
                                                           enabled: enabled, actions: actions))
            result.buttons.append(element)
        }
        for child in try elements(element, kAXChildrenAttribute, limit: 256, allowMissing: true, deadline: deadline) {
            try walk(child, depth: depth + 1)
        }
    }
    try walk(window, depth: 0)
    return result
}
func runPreflight(report: inout [String: Any], fixturePython: Bool = false) throws {
    try require(ciAllowed(ProcessInfo.processInfo.environment, platform: "macOS"),
                "Live preflight requires CI=true, GITHUB_ACTIONS=true and RUNNER_OS=macOS")
    report["ciGuard"] = true
    report["fixturePythonLoopback"] = fixturePython
    report["expectedApp"] = fixturePython ? "Python" : runnerAppName
    let deadline = ProcessInfo.processInfo.systemUptime + scanSeconds
    var selected: (OwnerSnapshot, AXUIElement, AXUIElement, WindowReadback, PromptMatch)?
    var scanPasses = 0
    while selected == nil {
        scanPasses += 1; report["scanPasses"] = scanPasses
        let processes = NSRunningApplication.runningApplications(withBundleIdentifier: ownerBundleID)
        report["candidateOwners"] = processes.count
        if processes.isEmpty { report["status"] = "no-owner" } else {
            try require(processes.count == 1, "System dialog owner is ambiguous; no action taken")
            let owner = currentOwner(processes[0])
            try require(verifiedOwner(owner), "System dialog owner identity not verified; no action taken")
            report["ownerPID"] = Int(owner.pid); report["ownerBundleID"] = owner.bundleID
            report["ownerBundlePath"] = owner.bundlePath; report["ownerExecutablePath"] = owner.executablePath
            let trusted = AXIsProcessTrusted(); report["axTrusted"] = trusted
            try require(trusted, "Accessibility preflight unavailable; permission was not requested")
            let app = AXUIElementCreateApplication(owner.pid)
            let windows = try elements(app, kAXWindowsAttribute, limit: 32, deadline: deadline)
            report["windowsInspected"] = windows.count
            var candidates: [(AXUIElement, WindowReadback, PromptMatch)] = []
            for window in windows {
                let readback = try readWindow(window, ownerPID: owner.pid, deadline: deadline)
                if let match = matchPrompt(owner: owner, window: readback.snapshot, fixturePython: fixturePython) {
                    candidates.append((window, readback, match))
                }
            }
            report["matchedWindows"] = candidates.count
            try require(candidates.count <= 1, "Runner network prompt is ambiguous; no action taken")
            if let candidate = candidates.first { selected = (owner, app, candidate.0, candidate.1, candidate.2); break }
            report["status"] = "no-matching-prompt"
        }
        // A Python prompt can be queued behind the separately handled runner
        // prompt. Only read during this bounded wait; there is still one action.
        let remaining = deadline - ProcessInfo.processInfo.systemUptime
        if !fixturePython || remaining <= 0.25 { report["ok"] = true; return }
        Thread.sleep(forTimeInterval: min(0.05, remaining))
    }
    guard let (owner, app, window, initial, match) = selected else { throw PreflightError(message: "Prompt selection is unavailable") }
    report["promptKind"] = fixturePython ? "fixture-python-local-network" : "runner-local-network"; report["app"] = match.app; report["action"] = "deny"
    // Re-read both identity and the exact element before the sole action. No
    // stale title, old owner PID, or replacement button can authorize a press.
    guard let liveProcess = NSRunningApplication(processIdentifier: owner.pid) else {
        throw PreflightError(message: "System dialog owner exited before action")
    }
    let liveOwner = currentOwner(liveProcess)
    try require(verifiedOwner(liveOwner) && liveOwner.pid == owner.pid, "System dialog owner changed before action")
    let currentWindows = try elements(app, kAXWindowsAttribute, limit: 32, deadline: deadline)
    try require(currentWindows.contains(where: { CFEqual($0, window) }), "Matched AX window disappeared before action")
    let fresh = try readWindow(window, ownerPID: owner.pid, deadline: deadline)
    guard let freshMatch = matchPrompt(owner: liveOwner, window: fresh.snapshot, fixturePython: fixturePython), freshMatch.app == match.app else {
        throw PreflightError(message: "Matched prompt changed before action")
    }
    let deny = fresh.buttons[freshMatch.denyIndex]
    try require(CFEqual(deny, initial.buttons[match.denyIndex]), "Matched deny button changed before action")
    try require(try elementPID(deny, deadline: deadline) == owner.pid, "Deny button owner changed")
    let press: AXError = try boundedAX(deny, deadline: deadline) {
        report["pressAttempted"] = true
        let result = AXUIElementPerformAction(deny, kAXPressAction as CFString)
        report["pressResult"] = Int(result.rawValue); report["press"] = result == .success
        return result
    }
    try require(press == .success, "AXPress did not report success; no retry or fallback: \(press.rawValue)")
    let pressedAt = ProcessInfo.processInfo.systemUptime
    let disappearanceDeadline = pressedAt + disappearanceSeconds
    while ProcessInfo.processInfo.systemUptime < disappearanceDeadline {
        if let live = NSRunningApplication(processIdentifier: owner.pid), !live.isTerminated {
            try require(verifiedOwner(currentOwner(live)), "System dialog owner changed during disappearance check")
            do {
                let remaining = try elements(app, kAXWindowsAttribute, limit: 32, deadline: disappearanceDeadline)
                if !remaining.contains(where: { CFEqual($0, window) }) {
                    try beforeDeadline(disappearanceDeadline)
                    report["disappeared"] = true; break
                }
            } catch {
                // A successful press may terminate UserNotificationCenter
                // between the live-process check and its AX reply. An AX read
                // failure alone never proves that the window disappeared.
                let confirmed = NSRunningApplication(processIdentifier: owner.pid)
                if confirmed == nil || confirmed!.isTerminated {
                    try beforeDeadline(disappearanceDeadline)
                    report["disappeared"] = true; break
                }
                throw error
            }
        } else {
            try beforeDeadline(disappearanceDeadline)
            report["disappeared"] = true; break
        }
        Thread.sleep(forTimeInterval: min(0.05, max(0, disappearanceDeadline - ProcessInfo.processInfo.systemUptime)))
    }
    report["disappearanceElapsedMs"] = (ProcessInfo.processInfo.systemUptime - pressedAt) * 1000
    try require(report["disappeared"] as? Bool == true, "The same runner network prompt did not disappear within 5 seconds")
    report["status"] = "denied-and-disappeared"; report["ok"] = true
}
#endif

let arguments = Array(CommandLine.arguments.dropFirst())
let fixturePython = arguments.first == "--python-loopback-fixture"
let outputArguments = fixturePython ? Array(arguments.dropFirst()) : arguments
let startedAt = ProcessInfo.processInfo.systemUptime
let output: URL? = outputArguments.count == 2 && outputArguments[0] == "--output"
    ? URL(fileURLWithPath: outputArguments[1]) : nil
var report: [String: Any] = [
    "schema": 1, "version": "6.0.47", "kind": "macos-ci-runner-prompt-preflight", "ok": false,
    "ciGuard": false, "axTrusted": NSNull(), "promptKind": NSNull(), "app": NSNull(), "action": NSNull(),
    "ownerPID": NSNull(), "pressAttempted": false, "press": false, "pressResult": NSNull(),
    "disappeared": NSNull(), "scanDeadlineSeconds": scanSeconds,
    "disappearanceDeadlineSeconds": disappearanceSeconds, "status": "not-run",
    "startedAt": ISO8601DateFormatter().string(from: Date())
]
var exitCode: Int32 = 0
do {
    if arguments == ["--self-test"] {
        report["selfTests"] = try selfTests(); report["status"] = "self-test-passed"; report["ok"] = true
    } else {
        try require(output != nil, "Usage: mouse-647-macos-ci-prompts.swift --self-test | [--python-loopback-fixture] --output receipt.json")
        #if os(macOS)
        try runPreflight(report: &report, fixturePython: fixturePython)
        #else
        throw PreflightError(message: "Live preflight is restricted to macOS")
        #endif
    }
} catch {
    report["ok"] = false; report["status"] = "failed"; report["error"] = error.localizedDescription
    exitCode = 1
}
report["elapsedMs"] = (ProcessInfo.processInfo.systemUptime - startedAt) * 1000
do {
    let data = try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys]) + Data("\n".utf8)
    if let output = output { try data.write(to: output, options: .atomic) }
    FileHandle.standardOutput.write(data)
} catch {
    FileHandle.standardError.write(Data("Cannot save CI prompt receipt: \(error.localizedDescription)\n".utf8))
    exitCode = 1
}
exit(exitCode)
