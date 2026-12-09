// Explicitly opted-in, disposable CI fixture only. This is separate from the
// read-only startup observer. No item/ACL/TCC API, permission request or fallback.
// Private input arrives on stdin; neither arguments nor output contain material.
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

struct Refusal: Error { let code: String }
func require(_ value: Bool, _ code: String) throws { if !value { throw Refusal(code: code) } }
func matches(_ value: String, _ pattern: String) -> Bool { value.range(of: pattern, options: .regularExpression) != nil }
let kind = "mouse665-owned-keychain-consent"
let securityBundle = "/System/Library/Frameworks/Security.framework/Versions/A/MachServices/SecurityAgent.bundle"
let securityExecutable = securityBundle + "/Contents/MacOS/SecurityAgent"
let securityIdentifier = "com.apple.SecurityAgent"
let systemKeychain = "/Library/Keychains/System.keychain"
struct Resource: Codable {
    let nonce: String, path: String, directory: String
    let device: UInt64, inode: UInt64
    let uid: UInt32
    var fileDevice: UInt64? = nil, fileInode: UInt64? = nil
    var name: String { "mouse665-consent-" + nonce }
}
struct Target: Codable {
    let pid: Int32, parentPid: Int32
    let uid: UInt32
    let executable: String, executableSHA256: String
}
struct Timing: Codable { let launchAt: Int64, deadline: Int64 }
struct ClosedAdmission: Codable {
    let creation: Resource
    let predecessorPID: Int32, parentPid: Int32
    let closedAt: Int64, replacementAt: Int64, coldNetworkDeniedAt: Int64, startedAt: Int64, deadline: Int64
}
struct Packet: Decodable {
    let schema: Int, mode: String, resource: Resource, material: String
    let target: Target?, timing: Timing?
    let closed: ClosedAdmission?
    init(schema: Int, mode: String, resource: Resource, material: String, target: Target?, timing: Timing?, closed: ClosedAdmission? = nil) {
        self.schema=schema;self.mode=mode;self.resource=resource;self.material=material;self.target=target;self.timing=timing;self.closed=closed
    }
}
struct ProcessFact: Equatable {
    let pid: Int32, parent: Int32
    let uid: UInt32, realUid: UInt32
    let path: String
    let startSeconds: UInt64, startMicroseconds: UInt64
}
func nowMS() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded(.down)) }
#if os(macOS)
let axCannotCompleteStatus = AXError.cannotComplete.rawValue
#else
let axCannotCompleteStatus: Int32 = -25204
#endif
struct AXReadFailure: Error {
    let attribute: String, status: Int32, at: Int64
    func receipt() -> [String:Any] {
        ["operation":"AXUIElementCopyAttributeValue","attribute":attribute,"status":status,"at":at]
    }
}
final class PromptDiscovery {
    var attempts=0, transientReadFailures=0
    var lastTransientRead: AXReadFailure?=nil
    func receipt() -> [String:Any] {
        ["attempts":attempts,"transientReadFailures":transientReadFailures,
         "lastTransientRead":lastTransientRead.map{$0.receipt() as Any} ?? NSNull()]
    }
}
func discoverPrompt<T>(_ progress:PromptDiscovery,check:() throws -> Void,read:() throws -> T?,pause:() throws -> Void) throws -> T {
    while true {
        try check();progress.attempts += 1
        do {
            if let found=try read() {return found}
        } catch let failure as AXReadFailure where failure.status == axCannotCompleteStatus {
            // Apple defines cannotComplete as a messaging failure. Discard the
            // entire pre-action scan and discover fresh objects in the original
            // budget. No other AX error, identity refusal or action is retried.
            progress.transientReadFailures += 1;progress.lastTransientRead=failure
        }
        try check();try pause()
    }
}
func timeAllowed(_ timing: Timing, _ now: Int64) -> Bool {
    timing.launchAt > 0 && timing.launchAt <= Int64.max - 20000 && timing.deadline == timing.launchAt + 20000
        && now >= timing.launchAt && now < timing.deadline
}
func targetAllowed(_ fact: ProcessFact, _ expected: Target, _ launch: Int64, _ now: Int64) -> Bool {
    guard launch > 1000 && now >= launch && fact.pid > 1 && fact.pid == expected.pid
        && fact.parent > 1 && fact.parent == expected.parentPid && fact.uid == expected.uid
        && fact.realUid == expected.uid && fact.path == expected.executable && fact.startSeconds > 0
        && fact.startSeconds <= UInt64(Int64.max / 1000) - 1 && fact.startMicroseconds < 1000000 else { return false }
    let born = Int64(fact.startSeconds * 1000 + fact.startMicroseconds / 1000)
    return born >= launch - 1000 && born <= now
}
func bundleAllowed(_ identifier: String, _ version: String, _ executable: String) -> Bool {
    identifier == "com.osminog.desktop.preview" && version == "6.0.65" && executable == "Mouse Browser"
}
func secureFieldAllowed(_ role: String, _ subrole: String, _ enabled: Bool) -> Bool {
    enabled && (role == "AXSecureTextField" || (role == "AXTextField" && subrole == "AXSecureTextField"))
}
func promptAllowed(texts: [String], buttons: [String], fields: Int, resource: Resource) -> Bool {
    let expected = ["Mouse wants to use your confidential information stored in “Mouse Safe Storage” in your keychain.",
                    "To allow this, enter the “" + resource.name + "” keychain password.", "Password:"]
    return Set(texts) == Set(expected) && texts.count == 3 && fields == 1
        && Set(buttons) == Set(["Help", "Always Allow", "Deny", "Allow"]) && buttons.count == 4
}
func buttonAllowed(title: String, action: String, count: Int) -> Bool { title == "Allow" && action == "AXPress" && count == 1 }
func selectionAllowed(_ selected: String, _ search: [String], _ owned: String) -> Bool {
    selected == owned && search.first == owned && Set(search).count == search.count
        && (search == [owned] || search == [owned, systemKeychain])
}
func resourceShape(_ resource: Resource) -> Bool {
    matches(resource.nonce, "^[a-f0-9]{32}$") && resource.uid > 0 && resource.device > 0 && resource.inode > 0
        && resource.directory.hasPrefix("/") && resource.directory.utf8.count <= 4096 && !resource.directory.contains("\0")
        && resource.path == resource.directory + "/" + resource.name + ".keychain-db"
        && URL(fileURLWithPath: resource.directory).lastPathComponent.hasPrefix("mouse665-keychain-")
        && ((resource.fileDevice == nil && resource.fileInode == nil)
            || ((resource.fileDevice ?? 0) > 0 && (resource.fileInode ?? 0) > 0))
}
func inodeRotation(_ original: Resource,_ current: Resource) -> Bool {
    resourceShape(original) && resourceShape(current) && original.nonce == current.nonce && original.path == current.path
        && original.directory == current.directory && original.device == current.device && original.inode == current.inode
        && original.uid == current.uid && original.fileDevice == current.fileDevice && (original.fileDevice ?? 0) > 0
        && (original.fileInode ?? 0) > 0 && (current.fileInode ?? 0) > 0 && original.fileInode != current.fileInode
}
func closedTimeAllowed(_ value: ClosedAdmission,_ now: Int64) -> Bool {
    value.predecessorPID > 1 && value.parentPid > 1 && value.predecessorPID != value.parentPid && value.closedAt > 0
        && value.closedAt <= value.replacementAt && value.replacementAt <= value.coldNetworkDeniedAt
        && value.coldNetworkDeniedAt <= value.startedAt && value.startedAt <= Int64.max - 5000
        && value.deadline == value.startedAt + 5000 && now >= value.startedAt && now < value.deadline
}
func authenticatedStates(_ initial: UInt32,_ locked: UInt32,_ unlocked: UInt32,_ final: UInt32) -> Bool {
    (locked & 1) == 0 && (unlocked & 1) == 1 && (initial & 1) == (final & 1)
}
func inputShape(_ packet: Packet) -> Bool {
    packet.schema == 1 && ["create", "consent", "admit"].contains(packet.mode) && resourceShape(packet.resource)
        && matches(packet.material, "^[A-Za-z0-9_-]{64}$")
        && ((packet.mode == "create" && packet.target == nil && packet.timing == nil && packet.closed == nil
             && packet.resource.fileDevice == nil && packet.resource.fileInode == nil)
            || (packet.mode == "consent" && packet.target != nil && packet.timing != nil && packet.closed == nil
                && (packet.resource.fileDevice ?? 0) > 0 && (packet.resource.fileInode ?? 0) > 0)
            || (packet.mode == "admit" && packet.target == nil && packet.timing == nil && packet.closed != nil
                && inodeRotation(packet.closed!.creation,packet.resource)))
}
func selfTest() throws -> Int {
    var count = 0
    func check(_ yes: Bool) throws { try require(yes, "self-test-failed"); count += 1 }
    let resource = Resource(nonce: String(repeating: "a", count: 32), path: "/private/tmp/mouse665-keychain-owned/mouse665-consent-" + String(repeating: "a", count: 32) + ".keychain-db", directory: "/private/tmp/mouse665-keychain-owned", device: 1, inode: 2, uid: 501)
    try check(resourceShape(resource))
    for nonce in ["", "a", String(repeating: "g", count: 32), String(repeating: "a", count: 31), String(repeating: "a", count: 33)] {
        try check(!resourceShape(Resource(nonce: nonce, path: resource.path, directory: resource.directory, device: 1, inode: 2, uid: 501)))
    }
    for path in [systemKeychain, "/Users/runner/Library/Keychains/login.keychain-db", resource.path + "/other"] {
        try check(!resourceShape(Resource(nonce: resource.nonce, path: path, directory: resource.directory, device: 1, inode: 2, uid: 501)))
    }
    let timing = Timing(launchAt: 100000, deadline: 120000)
    try check(timeAllowed(timing, 100000)); try check(timeAllowed(timing, 119999))
    for time in [99999,120000,120001] { try check(!timeAllowed(timing, Int64(time))) }
    try check(!timeAllowed(Timing(launchAt: 100000, deadline: 120001), 101000))
    let target = Target(pid: 42, parentPid: 41, uid: 501, executable: "/owned/Mouse Browser", executableSHA256: String(repeating: "a", count: 64))
    let fact = ProcessFact(pid: 42, parent: 41, uid: 501, realUid: 501, path: target.executable, startSeconds: 100, startMicroseconds: 0)
    try check(targetAllowed(fact, target, 100000, 100000))
    for other in [ProcessFact(pid: 43,parent: 41,uid: 501,realUid: 501,path: target.executable,startSeconds: 100,startMicroseconds: 0),
                  ProcessFact(pid: 42,parent: 40,uid: 501,realUid: 501,path: target.executable,startSeconds: 100,startMicroseconds: 0),
                  ProcessFact(pid: 42,parent: 41,uid: 502,realUid: 501,path: target.executable,startSeconds: 100,startMicroseconds: 0),
                  ProcessFact(pid: 42,parent: 41,uid: 501,realUid: 502,path: target.executable,startSeconds: 100,startMicroseconds: 0),
                  ProcessFact(pid: 42,parent: 41,uid: 501,realUid: 501,path: "/foreign",startSeconds: 100,startMicroseconds: 0),
                  ProcessFact(pid: 42,parent: 41,uid: 501,realUid: 501,path: target.executable,startSeconds: 98,startMicroseconds: 0)] {
        try check(!targetAllowed(other, target, 100000, 100000))
    }
    let texts = ["Mouse wants to use your confidential information stored in “Mouse Safe Storage” in your keychain.", "To allow this, enter the “" + resource.name + "” keychain password.", "Password:"]
    let buttons = ["Help","Always Allow","Deny","Allow"]
    try check(promptAllowed(texts: texts,buttons: buttons,fields: 1,resource: resource))
    try check(!promptAllowed(texts: texts,buttons: buttons,fields: 2,resource: resource))
    try check(!promptAllowed(texts: texts,buttons: buttons + ["Allow"],fields: 1,resource: resource))
    try check(!promptAllowed(texts: texts + ["foreign"],buttons: buttons,fields: 1,resource: resource))
    try check(!promptAllowed(texts: [texts[0],"To allow this, enter the “login” keychain password.",texts[2]],buttons: buttons,fields: 1,resource: resource))
    try check(buttonAllowed(title: "Allow",action: "AXPress",count: 1))
    for title in ["Always Allow","Deny","Allow Once","allow",""] { try check(!buttonAllowed(title: title,action: "AXPress",count: 1)) }
    try check(!buttonAllowed(title: "Allow",action: "AXPress",count: 2))
    try check(!buttonAllowed(title: "Allow",action: "AXShowMenu",count: 1))
    try check(selectionAllowed(resource.path,[resource.path],resource.path))
    try check(selectionAllowed(resource.path,[resource.path,systemKeychain],resource.path))
    for search in [[systemKeychain,resource.path],[resource.path,resource.path],[resource.path,"/foreign/System.keychain"],[resource.path,systemKeychain,"/foreign"]] { try check(!selectionAllowed(resource.path,search,resource.path)) }
    try check(!selectionAllowed(systemKeychain,[resource.path,systemKeychain],resource.path))
    for material in ["",String(repeating: "a", count: 63),String(repeating: "a", count: 65),String(repeating: "!", count: 64)] {
        try check(!inputShape(Packet(schema: 1,mode: "create",resource: resource,material: material,target: nil,timing: nil)))
    }
    try check(!timeAllowed(Timing(launchAt: Int64.max, deadline: Int64.max), Int64.max))
    for future in [ProcessFact(pid:42,parent:41,uid:501,realUid:501,path:target.executable,startSeconds:101,startMicroseconds:0),
                   ProcessFact(pid:42,parent:41,uid:501,realUid:501,path:target.executable,startSeconds:100,startMicroseconds:1000),
                   ProcessFact(pid:42,parent:41,uid:501,realUid:501,path:target.executable,startSeconds:100,startMicroseconds:1000000),
                   ProcessFact(pid:42,parent:41,uid:501,realUid:501,path:target.executable,startSeconds:UInt64.max,startMicroseconds:0)] {
        try check(!targetAllowed(future,target,100000,100000))
    }
    try check(bundleAllowed("com.osminog.desktop.preview","6.0.65","Mouse Browser"))
    for other in [("foreign","6.0.65","Mouse Browser"),("com.osminog.desktop.preview","6.0.64","Mouse Browser"),("com.osminog.desktop.preview","6.0.65","Foreign")] { try check(!bundleAllowed(other.0,other.1,other.2)) }
    try check(secureFieldAllowed("AXSecureTextField","",true));try check(secureFieldAllowed("AXTextField","AXSecureTextField",true))
    for other in [("AXTextField","",true),("AXTextArea","AXSecureTextField",true),("AXTextField","AXSecureTextField",false),("AXSecureTextField","",false)] { try check(!secureFieldAllowed(other.0,other.1,other.2)) }
    var created=resource;created.fileDevice=1;created.fileInode=3
    try check(resourceShape(created));try check(!inputShape(Packet(schema:1,mode:"create",resource:created,material:String(repeating:"a",count:64),target:nil,timing:nil)))
    try check(inputShape(Packet(schema:1,mode:"consent",resource:created,material:String(repeating:"a",count:64),target:target,timing:timing)))
    try check(!inputShape(Packet(schema:1,mode:"consent",resource:resource,material:String(repeating:"a",count:64),target:target,timing:timing)))
    created.fileInode=nil;try check(!resourceShape(created));created.fileInode=0;try check(!resourceShape(created))
    var original=resource;original.fileDevice=1;original.fileInode=3
    var rotated=original;rotated.fileInode=4
    let closed=ClosedAdmission(creation:original,predecessorPID:42,parentPid:41,closedAt:90000,replacementAt:91000,coldNetworkDeniedAt:92000,startedAt:100000,deadline:105000)
    try check(inodeRotation(original,rotated));try check(!inodeRotation(original,original))
    var foreign=rotated;foreign.fileDevice=2;try check(!inodeRotation(original,foreign))
    foreign.fileDevice=1;foreign.fileInode=nil;try check(!inodeRotation(original,foreign))
    try check(closedTimeAllowed(closed,100000));try check(closedTimeAllowed(closed,104999))
    for value in [99999,105000,105001] {try check(!closedTimeAllowed(closed,Int64(value)))}
    try check(inputShape(Packet(schema:1,mode:"admit",resource:rotated,material:String(repeating:"a",count:64),target:nil,timing:nil,closed:closed)))
    try check(!inputShape(Packet(schema:1,mode:"admit",resource:rotated,material:String(repeating:"a",count:64),target:target,timing:nil,closed:closed)))
    try check(!inputShape(Packet(schema:1,mode:"admit",resource:rotated,material:String(repeating:"a",count:64),target:nil,timing:timing,closed:closed)))
    try check(!inputShape(Packet(schema:1,mode:"consent",resource:rotated,material:String(repeating:"a",count:64),target:target,timing:timing,closed:closed)))
    try check(authenticatedStates(7,6,7,7));try check(authenticatedStates(6,6,7,6))
    let badStates:[[UInt32]] = [[7,7,7,7],[7,6,6,7],[6,6,7,7],[7,6,7,6]]
    for states in badStates {try check(!authenticatedStates(states[0],states[1],states[2],states[3]))}
    try check(axCannotCompleteStatus == -25204)
    // This is the same discovery loop used by consent(), with a virtual clock
    // and no native actions. A failed partial read never becomes a Prompt.
    let discovery=PromptDiscovery();var clock:Int64=100000,reads=0,pauses=0
    let found:Int=try discoverPrompt(discovery,check:{try require(timeAllowed(timing,clock),"original-shell-deadline")},read:{
        reads += 1
        if reads == 1 {throw AXReadFailure(attribute:"AXWindows",status:axCannotCompleteStatus,at:clock)}
        return reads == 2 ? nil : 42
    },pause:{pauses += 1;clock += 50})
    try check(found == 42 && reads == 3 && pauses == 2 && discovery.attempts == 3)
    try check(discovery.transientReadFailures == 1 && discovery.lastTransientRead?.attribute == "AXWindows" && discovery.lastTransientRead?.at == 100000)
    for status in [Int32(-25200),-25201,-25202,-25205,-25206,-25211,-25212] {
        let refused=PromptDiscovery();var waited=false,returned=false
        do {
            let _:Int=try discoverPrompt(refused,check:{},read:{throw AXReadFailure(attribute:"AXWindows",status:status,at:clock)},pause:{waited=true})
            returned=true
        } catch let failure as AXReadFailure {try check(failure.status == status)}
        try check(!returned && !waited && refused.attempts == 1 && refused.transientReadFailures == 0)
    }
    for code in ["ax-read-failed","wrong-keychain-or-prompt","foreign-security-owner","candidate-changed","resource-file-changed"] {
        let refused=PromptDiscovery();var waited=false,returned=false
        do {
            let _:Int=try discoverPrompt(refused,check:{},read:{throw Refusal(code:code)},pause:{waited=true})
            returned=true
        } catch let failure as Refusal {try check(failure.code == code)}
        try check(!returned && !waited && refused.attempts == 1 && refused.transientReadFailures == 0)
    }
    let changed=PromptDiscovery();var validations=0,changedReturned=false
    do {
        let _:Int=try discoverPrompt(changed,check:{},read:{
            validations += 1;try require(validations == 1,"candidate-changed")
            throw AXReadFailure(attribute:"AXChildren",status:axCannotCompleteStatus,at:clock)
        },pause:{})
        changedReturned=true
    } catch let failure as Refusal {try check(failure.code == "candidate-changed")}
    try check(!changedReturned && validations == 2 && changed.attempts == 2 && changed.transientReadFailures == 1)
    let expired=PromptDiscovery();clock=119950;var deadlineReturned=false
    do {
        let _:Int=try discoverPrompt(expired,check:{try require(timeAllowed(timing,clock),"original-shell-deadline")},read:{
            throw AXReadFailure(attribute:"AXWindows",status:axCannotCompleteStatus,at:clock)
        },pause:{clock += 50})
        deadlineReturned=true
    } catch let failure as Refusal {try check(failure.code == "original-shell-deadline")}
    try check(!deadlineReturned && clock == timing.deadline && expired.attempts == 1 && expired.transientReadFailures == 1)
    return count
}

#if os(macOS)
func hash(_ bytes: Data) -> String { SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined() }
func canonical(_ path: String) -> String { URL(fileURLWithPath: path).resolvingSymlinksInPath().standardizedFileURL.path }
struct FileFact: Equatable {
    let device: UInt64, inode: UInt64
    let uid: UInt32, mode: UInt32
    let size: Int64, modified: Int64, modifiedNS: Int64, changed: Int64, changedNS: Int64
    init(_ value: stat) throws {
        try require(value.st_dev > 0 && value.st_ino > 0,"file-identity-invalid")
        device=UInt64(value.st_dev);inode=UInt64(value.st_ino);uid=value.st_uid;mode=UInt32(value.st_mode);size=Int64(value.st_size)
        modified=Int64(value.st_mtimespec.tv_sec);modifiedNS=Int64(value.st_mtimespec.tv_nsec)
        changed=Int64(value.st_ctimespec.tv_sec);changedNS=Int64(value.st_ctimespec.tv_nsec)
    }
}
func ownedBytes(_ path: String,_ uid: UInt32,_ limit: Int,executable: Bool = false) throws -> (Data,FileFact) {
    var named=stat();try require(lstat(path,&named)==0 && canonical(path)==path,"candidate-file-unavailable")
    try require(named.st_mode & mode_t(S_IFMT)==mode_t(S_IFREG) && named.st_uid==uid && named.st_mode & 0o022==0
        && named.st_size>0 && named.st_size<=Int64(limit) && (!executable || named.st_mode & 0o100 != 0),"candidate-file-owner-mode")
    let descriptor=open(path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);try require(descriptor>=0,"candidate-open-failed");defer{close(descriptor)}
    var opened=stat();try require(fstat(descriptor,&opened)==0,"candidate-stat-failed")
    let identity=try FileFact(opened),namedIdentity=try FileFact(named);try require(identity == namedIdentity,"candidate-file-replaced")
    let data=try FileHandle(fileDescriptor:descriptor,closeOnDealloc:false).read(upToCount:limit+1) ?? Data()
    var after=stat(),afterName=stat();try require(fstat(descriptor,&after)==0 && lstat(path,&afterName)==0,"candidate-stat-failed")
    let afterIdentity=try FileFact(after),afterNamedIdentity=try FileFact(afterName)
    try require(Int64(data.count)==identity.size && data.count<=limit && identity==afterIdentity && identity==afterNamedIdentity,"candidate-bytes-raced")
    return(data,identity)
}
struct CandidateFiles: Equatable { let executable: FileFact, info: FileFact; let executableSHA256: String, infoSHA256: String }
func candidateFiles(_ target: Target) throws -> CandidateFiles {
    guard let runner=ProcessInfo.processInfo.environment["RUNNER_TEMP"] else {throw Refusal(code:"runner-temp-missing")}
    try require(target.executable.utf8.count<=4096 && !target.executable.contains("\0"),"candidate-path-bound")
    let executableURL=URL(fileURLWithPath:target.executable),bundle=executableURL.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let applications=bundle.deletingLastPathComponent(),root=applications.deletingLastPathComponent()
    try require(root.deletingLastPathComponent().path==canonical(runner) && root.lastPathComponent.hasPrefix("mouse665-signed-upgrade-")
        && applications.lastPathComponent=="Applications" && bundle.lastPathComponent=="Mouse Browser.app"
        && target.executable==bundle.path+"/Contents/MacOS/Mouse Browser" && canonical(target.executable)==target.executable,"candidate-path")
    _ = try ordinary(root.path,uid:target.uid,directory:true)
    let (bytes,file)=try ownedBytes(target.executable,target.uid,64*1024*1024,executable:true)
    let (infoData,info)=try ownedBytes(bundle.path+"/Contents/Info.plist",target.uid,1024*1024)
    guard let plist=try PropertyListSerialization.propertyList(from:infoData,options:[],format:nil) as? [String:Any],
          let identifier=plist["CFBundleIdentifier"] as? String,let version=plist["CFBundleShortVersionString"] as? String,
          let executable=plist["CFBundleExecutable"] as? String else {throw Refusal(code:"candidate-bundle-invalid")}
    try require(bundleAllowed(identifier,version,executable),"candidate-bundle-version")
    let digest=hash(bytes);try require(digest==target.executableSHA256,"candidate-executable-bytes")
    return CandidateFiles(executable:file,info:info,executableSHA256:digest,infoSHA256:hash(infoData))
}
func ordinary(_ path: String, uid: UInt32, directory: Bool) throws -> stat {
    var info = stat(); try require(lstat(path,&info) == 0, "owned-path-unavailable")
    let type = info.st_mode & mode_t(S_IFMT)
    try require(type == mode_t(directory ? S_IFDIR : S_IFREG) && info.st_uid == uid && info.st_mode & 0o077 == 0, "owned-path-mode-or-owner")
    try require(canonical(path) == path, "owned-path-symlink")
    return info
}
func resourceCheck(_ value: Resource, created: Bool) throws {
    try require(resourceShape(value) && value.uid == getuid() && getuid() == geteuid(), "resource-owner")
    guard let runner = ProcessInfo.processInfo.environment["RUNNER_TEMP"] else { throw Refusal(code: "runner-temp-missing") }
    let root = canonical(runner)
    try require(URL(fileURLWithPath:value.directory).deletingLastPathComponent().path==root
        && value.directory.hasPrefix(root + "/mouse665-keychain-"), "resource-outside-runner")
    let info = try ordinary(value.directory,uid: value.uid,directory: true)
    try require(info.st_dev>0 && info.st_ino>0,"resource-directory-identity")
    try require(UInt64(info.st_dev) == value.device && UInt64(info.st_ino) == value.inode, "resource-directory-changed")
    if created {
        let file=try ordinary(value.path,uid:value.uid,directory:false),identity=try FileFact(file)
        guard let device=value.fileDevice,let inode=value.fileInode else {throw Refusal(code:"resource-file-identity-missing")}
        try require(identity.device==device && identity.inode==inode,"resource-file-changed")
    }
    else { var unused = stat(); try require(lstat(value.path,&unused) != 0 && errno == ENOENT, "resource-already-exists") }
}
func processFact(_ pid: Int32) throws -> ProcessFact {
    var info = proc_bsdinfo(); let size = MemoryLayout<proc_bsdinfo>.stride
    try require(proc_pidinfo(pid,PROC_PIDTBSDINFO,0,&info,Int32(size)) == Int32(size), "process-unavailable")
    // Same SDK expansion actually compiled in the Source16 read-only observer.
    var bytes = [CChar](repeating: 0,count: 4 * Int(MAXPATHLEN))
    let length = bytes.withUnsafeMutableBytes { proc_pidpath(pid,$0.baseAddress,UInt32($0.count)) }
    try require(length > 0 && Int(length) < bytes.count && info.pbi_pid == UInt32(pid), "process-path-unavailable")
    return ProcessFact(pid: pid,parent: Int32(info.pbi_ppid),uid: info.pbi_uid,realUid: info.pbi_ruid,path: String(cString: bytes),startSeconds: info.pbi_start_tvsec,startMicroseconds: info.pbi_start_tvusec)
}
func appleCode(_ pid: Int32) -> Bool {
    var code: SecCode?, requirement: SecRequirement?
    let flags = SecCSFlags(rawValue: 0)
    guard SecCodeCopyGuestWithAttributes(nil,[kSecGuestAttributePid as String:NSNumber(value: pid)] as CFDictionary,flags,&code) == errSecSuccess,let code=code,
          SecRequirementCreateWithString(("anchor apple and identifier \"" + securityIdentifier + "\"") as CFString,flags,&requirement) == errSecSuccess,let requirement=requirement else { return false }
    return SecCodeCheckValidity(code,flags,requirement) == errSecSuccess
}
func keychainPath(_ key: SecKeychain) throws -> String {
    var bytes = [CChar](repeating: 0,count: 4096); var size=UInt32(bytes.count)
    let result=bytes.withUnsafeMutableBufferPointer{SecKeychainGetPath(key,&size,$0.baseAddress!)}
    try require(result == errSecSuccess && size > 0 && size < 4096 && bytes[Int(size)]==0, "selection-path-unavailable")
    return String(cString: bytes)
}
func selectedPaths() throws -> (String,[String]) {
    var selected: SecKeychain?, list: CFArray?
    try require(SecKeychainCopyDefault(&selected) == errSecSuccess && selected != nil && SecKeychainCopySearchList(&list) == errSecSuccess, "selection-unavailable")
    guard let keys=list as? [SecKeychain],keys.count <= 2 else { throw Refusal(code: "selection-extra-keychain") }
    return (try keychainPath(selected!),try keys.map(keychainPath))
}
func selectionCheck(_ resource: Resource) throws -> [String:Any] {
    let (selected,search)=try selectedPaths()
    try require(selectionAllowed(selected,search,resource.path), "selection-not-owned")
    return ["defaultPathSHA256":hash(Data(selected.utf8)),"search":search.map { ["name":URL(fileURLWithPath:$0).lastPathComponent,"pathSHA256":hash(Data($0.utf8)),"isOwned":$0 == resource.path] }]
}
func resourceReceipt(_ value: Resource) -> [String:Any] {
    var receipt:[String:Any] = ["name":value.name,"nonce":value.nonce,"pathSHA256":hash(Data(value.path.utf8)),"uid":value.uid,"directoryDevice":value.device,"directoryInode":value.inode]
    if let device=value.fileDevice,let inode=value.fileInode {receipt["fileDevice"]=device;receipt["fileInode"]=inode};return receipt
}
func create(_ packet: Packet) throws -> [String:Any] {
    try resourceCheck(packet.resource,created:false)
    var key: SecKeychain?; let bytes=Array(packet.material.utf8)
    let created=packet.resource.path.withCString { path in bytes.withUnsafeBytes { raw in SecKeychainCreate(path,UInt32(bytes.count),raw.baseAddress,false,nil,&key) } }
    try require(created == errSecSuccess && key != nil,"create-owned-keychain-failed")
    try require(try keychainPath(key!) == packet.resource.path,"created-keychain-path")
    let descriptor=open(packet.resource.path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);try require(descriptor>=0,"created-keychain-open");defer{close(descriptor)}
    var createdInfo=stat();try require(fstat(descriptor,&createdInfo)==0 && createdInfo.st_mode & mode_t(S_IFMT)==mode_t(S_IFREG)
        && createdInfo.st_uid==packet.resource.uid && canonical(packet.resource.path)==packet.resource.path,"created-keychain-owner")
    try require(fchmod(descriptor,0o600) == 0,"created-keychain-mode")
    try require(fstat(descriptor,&createdInfo)==0,"created-keychain-stat");let identity=try FileFact(createdInfo)
    var resource=packet.resource;resource.fileDevice=identity.device;resource.fileInode=identity.inode
    try resourceCheck(resource,created:true)
    let unlocked=bytes.withUnsafeBytes { raw in SecKeychainUnlock(key!,UInt32(bytes.count),raw.baseAddress,true) }
    try require(unlocked == errSecSuccess,"unlock-owned-keychain-failed")
    try resourceCheck(resource,created:true)
    return ["schema":1,"kind":kind,"mode":"create","fixtureOnly":true,"status":"created","resource":resourceReceipt(resource),"secretTransport":"private-pipe","secretReadbacks":0,"aclOperations":0,"loginKeychainOperations":0]
}
var admissionProgress:[String:Any]?=nil
func admit(_ packet: Packet) throws -> [String:Any] {
    guard let closed=packet.closed else {throw Refusal(code:"closed-admission-missing")}
    let started=nowMS(),resource=packet.resource
    try require(inodeRotation(closed.creation,resource) && closedTimeAllowed(closed,started),"closed-admission-boundary")
    try require(getppid()==closed.parentPid && getpid()>1 && getpid() != closed.predecessorPID,"closed-admission-parent")
    let remaining=closed.deadline-started
    var timer=itimerval();timer.it_value.tv_sec=numericCast(remaining/1000);timer.it_value.tv_usec=numericCast((remaining%1000)*1000)
    try require(setitimer(ITIMER_REAL,&timer,nil)==0,"closed-admission-timer")
    try resourceCheck(resource,created:true)
    let descriptor=open(resource.path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW)
    try require(descriptor>=0,"closed-resource-open");defer{close(descriptor)}
    var authentication:[String:Any] = ["openResult":NSNull(),"initialStatus":NSNull(),"initialUnlocked":NSNull(),
        "lockResult":NSNull(),"lockedStatus":NSNull(),"lockedObserved":false,"unlockResult":NSNull(),
        "unlockedStatus":NSNull(),"unlockedObserved":false,"restoreLockResult":NSNull(),"finalStatus":NSNull(),
        "finalUnlocked":NSNull(),"resourceRevalidated":false,"secretReadbacks":0,"aclOperations":0,"loginKeychainOperations":0]
    func progress(_ phase:String) {admissionProgress=["phase":phase,"authentication":authentication,"observedAt":nowMS()]}
    func bound() throws {
        try require(closedTimeAllowed(closed,nowMS()) && getppid()==closed.parentPid,"closed-admission-expired-or-orphaned")
        errno=0;let exists=kill(closed.predecessorPID,0)
        try require(exists == -1 && errno == ESRCH,"closed-predecessor-still-present")
        try resourceCheck(resource,created:true)
        var opened=stat();try require(fstat(descriptor,&opened)==0,"closed-resource-stat")
        try require(opened.st_dev>0 && opened.st_ino>0 && UInt64(opened.st_dev)==resource.fileDevice
            && UInt64(opened.st_ino)==resource.fileInode && opened.st_uid==resource.uid
            && opened.st_mode & mode_t(S_IFMT)==mode_t(S_IFREG) && opened.st_mode & 0o7777 == 0o600,
            "closed-resource-descriptor-changed")
        _ = try selectionCheck(resource)
    }
    try bound();progress("open")
    var optionalKey:SecKeychain?
    let openResult=resource.path.withCString{SecKeychainOpen($0,&optionalKey)}
    authentication["openResult"]=openResult;progress("opened")
    try bound();try require(openResult==errSecSuccess && optionalKey != nil,"closed-keychain-open-failed")
    let key=optionalKey!
    try require(try keychainPath(key)==resource.path,"closed-keychain-path")
    func status(_ label:String) throws -> UInt32 {
        try bound();progress(label)
        var flags:SecKeychainStatus=0
        let result=SecKeychainGetStatus(key,&flags)
        authentication[label]=["result":result,"flags":flags];progress(label+"-returned")
        try bound();try require(result==errSecSuccess,"closed-keychain-status-failed")
        return UInt32(flags)
    }
    let initial=try status("initialStatus"),initialUnlocked=(initial & UInt32(kSecUnlockStateStatus)) != 0
    authentication["initialUnlocked"]=initialUnlocked
    try bound();progress("lock")
    let lockResult=SecKeychainLock(key)
    authentication["lockResult"]=lockResult;progress("lock-returned")
    try bound();try require(lockResult==errSecSuccess,"closed-keychain-lock-failed")
    let locked=try status("lockedStatus")
    try require((locked & UInt32(kSecUnlockStateStatus))==0,"closed-keychain-not-observed-locked")
    authentication["lockedObserved"]=true
    // A success from an already-unlocked Keychain is not password proof.
    // This call is admitted only after the actual locked status above.
    try bound();progress("unlock")
    var material=Array(packet.material.utf8);defer{material.withUnsafeMutableBytes{$0.initializeMemory(as:UInt8.self,repeating:0)}}
    let unlockResult=material.withUnsafeBytes{SecKeychainUnlock(key,UInt32(material.count),$0.baseAddress,true)}
    authentication["unlockResult"]=unlockResult;progress("unlock-returned")
    try bound();try require(unlockResult==errSecSuccess,"closed-keychain-original-material-refused")
    let unlocked=try status("unlockedStatus")
    try require((unlocked & UInt32(kSecUnlockStateStatus)) != 0,"closed-keychain-not-observed-unlocked")
    authentication["unlockedObserved"]=true
    if !initialUnlocked {
        try bound();progress("restore-lock")
        let result=SecKeychainLock(key)
        authentication["restoreLockResult"]=result;progress("restore-lock-returned")
        try bound();try require(result==errSecSuccess,"closed-keychain-lock-state-restore-failed")
    }
    let final=try status("finalStatus")
    authentication["finalUnlocked"]=(final & UInt32(kSecUnlockStateStatus)) != 0
    try require(authenticatedStates(initial,locked,unlocked,final),"closed-keychain-authentication-state-differs")
    try bound();let selection=try selectionCheck(resource);try bound()
    authentication["resourceRevalidated"]=true;progress("authenticated")
    return ["schema":1,"kind":kind,"mode":"admit","fixtureOnly":true,"status":"authenticated",
        "creation":resourceReceipt(closed.creation),"resource":resourceReceipt(resource),"selection":selection,
        "process":["pid":getpid(),"parentPid":getppid(),"uid":getuid()],
        "boundary":["predecessorPID":closed.predecessorPID,"closedAt":closed.closedAt,"replacementAt":closed.replacementAt,"coldNetworkDeniedAt":closed.coldNetworkDeniedAt],
        "timing":["startedAt":closed.startedAt,"deadline":closed.deadline,"helperStartedAt":started,"completedAt":nowMS()],
        "authentication":authentication,"secretTransport":"private-pipe"]
}
final class Budget {
    let timing: Timing
    var operations=0
    init(_ timing: Timing) { self.timing=timing }
    func check() throws { try require(timeAllowed(timing,nowMS()),"original-shell-deadline"); operations += 1; try require(operations <= 12000,"operation-budget") }
    func timeout(_ element: AXUIElement) throws {
        try check(); let left=Float(Double(timing.deadline-nowMS())/1000)
        try require(left > 0,"original-shell-deadline")
        try require(AXUIElementSetMessagingTimeout(element,min(0.10,left)) == .success,"ax-timeout-unavailable")
    }
}
func armDeadline(_ timing: Timing) throws {
    let now=nowMS();try require(timeAllowed(timing,now),"original-shell-deadline")
    let remaining=timing.deadline-now
    var timer=itimerval();timer.it_value.tv_sec=numericCast(remaining/1000);timer.it_value.tv_usec=numericCast((remaining%1000)*1000)
    try require(setitimer(ITIMER_REAL,&timer,nil)==0,"deadline-timer-unavailable")
}
struct ActionProgress {
    var phase="not-started"
    var secureValueWriteAttempts=0,secureValueWriteReturns=0,secureValueWrites=0
    var allowPressAttempts=0,allowPressReturns=0,allowPresses=0
    var valueWriteResult:Int32?=nil,pressResult:Int32?=nil
    var lastObservedAt:Int64=0
    func receipt(includePhase:Bool) -> [String:Any] {
        var value:[String:Any] = ["secureValueWriteAttempts":secureValueWriteAttempts,"secureValueWriteReturns":secureValueWriteReturns,"secureValueWrites":secureValueWrites,
            "allowPressAttempts":allowPressAttempts,"allowPressReturns":allowPressReturns,"allowPresses":allowPresses,
            "valueWriteResult":valueWriteResult.map{NSNumber(value:$0) as Any} ?? NSNull(),"pressResult":pressResult.map{NSNumber(value:$0) as Any} ?? NSNull(),"lastObservedAt":lastObservedAt]
        if includePhase {value["phase"]=phase};return value
    }
}
var actionProgress:ActionProgress?=nil
var promptDiscovery:PromptDiscovery?=nil
func progressEvent(_ phase:String) throws {
    guard var progress=actionProgress else {throw Refusal(code:"action-ledger-missing")}
    progress.phase=phase;progress.lastObservedAt=nowMS();actionProgress=progress
    var bytes=try JSONSerialization.data(withJSONObject:["schema":1,"kind":kind+"-event","fixtureOnly":true,"phase":phase,"progress":progress.receipt(includePhase:false)],options:[.sortedKeys]);bytes.append(10)
    try require(bytes.count<=512,"action-ledger-bound")
    let written=bytes.withUnsafeBytes{Darwin.write(STDERR_FILENO,$0.baseAddress,bytes.count)}
    try require(written==bytes.count,"action-ledger-write-failed")
}
func attr(_ element: AXUIElement,_ name: String,_ budget: Budget) throws -> CFTypeRef? {
    // An application object's timeout does not cover its children or even an
    // equal AX reference. Set it on every actual object used by each call.
    try budget.timeout(element); var value: CFTypeRef?
    let result=AXUIElementCopyAttributeValue(element,name as CFString,&value)
    try budget.check(); if result == .noValue || result == .attributeUnsupported { return nil }
    guard result == .success else {throw AXReadFailure(attribute:name,status:result.rawValue,at:nowMS())};return value
}
func elementPid(_ element: AXUIElement,_ budget:Budget) throws -> Int32 {try budget.timeout(element);var pid:pid_t=0;try require(AXUIElementGetPid(element,&pid) == .success,"ax-pid-unavailable");try budget.check();return pid}
func frame(_ element: AXUIElement,_ budget: Budget) throws -> CGRect {
    guard let p=try attr(element,"AXPosition",budget),let s=try attr(element,"AXSize",budget),CFGetTypeID(p)==AXValueGetTypeID(),CFGetTypeID(s)==AXValueGetTypeID() else { throw Refusal(code:"ax-geometry-missing") }
    var point=CGPoint.zero,size=CGSize.zero
    try require(AXValueGetValue(p as! AXValue,.cgPoint,&point) && AXValueGetValue(s as! AXValue,.cgSize,&size),"ax-geometry-invalid")
    let box=CGRect(origin:point,size:size);try require(!box.isEmpty && !box.isInfinite && !box.isNull,"ax-geometry-invalid");return box
}
struct Prompt {
    let owner: ProcessFact, window: AXUIElement, field: AXUIElement, button: AXUIElement
    let windowID: Int64, bounds: CGRect, texts: [String], buttons: [String]
}
func prompt(_ resource: Resource,_ budget: Budget) throws -> Prompt? {
    try budget.check()
    let apps=NSRunningApplication.runningApplications(withBundleIdentifier:securityIdentifier)
    try require(apps.count <= 4,"system-owner-count")
    var found:[Prompt]=[]
    for app in apps {
        let owner=try processFact(app.processIdentifier)
        try require(owner.uid == resource.uid && owner.realUid == resource.uid && owner.path == securityExecutable && app.bundleURL?.path == securityBundle && appleCode(owner.pid),"foreign-security-owner");try budget.check()
        let application=AXUIElementCreateApplication(owner.pid);try budget.timeout(application)
        let windows=(try attr(application,"AXWindows",budget) as? [AXUIElement]) ?? []
        try require(windows.count <= 4,"system-window-count")
        for window in windows {
            try require(try elementPid(window,budget) == owner.pid,"foreign-window")
            try require(try attr(window,"AXRole",budget) as? String == "AXWindow","wrong-window-role")
            var texts:[String]=[],buttons:[String]=[],fields:[AXUIElement]=[],allows:[AXUIElement]=[],visited:[AXUIElement]=[]
            func walk(_ element: AXUIElement,_ depth: Int) throws {
                try budget.check();try require(depth <= 7 && visited.count < 96 && !visited.contains(where:{CFEqual($0,element)}),"ax-tree-bound")
                visited.append(element);try require(try elementPid(element,budget) == owner.pid,"foreign-element")
                let role=(try attr(element,"AXRole",budget) as? String) ?? ""
                if ["AXTextField","AXSecureTextField","AXTextArea","AXComboBox"].contains(role) {
                    let subrole=(try attr(element,"AXSubrole",budget) as? String) ?? ""
                    let enabled=(try attr(element,"AXEnabled",budget) as? Bool) == true
                    try require(secureFieldAllowed(role,subrole,enabled),"not-secure-enabled-field")
                    fields.append(element);return // Never read any input value.
                }
                if role == "AXStaticText",let text=try attr(element,"AXValue",budget) as? String {
                    try require(text.utf8.count <= 1024,"static-text-bound");if !text.isEmpty { texts.append(text) }
                }
                if role == "AXButton" {
                    let title=(try attr(element,"AXTitle",budget) as? String) ?? ""
                    // The original observer used AXDescription for an untitled
                    // help button. Only Help may use that observed fallback;
                    // the action target still requires the actual title Allow.
                    let label=title.isEmpty ? ((try attr(element,"AXDescription",budget) as? String) ?? "") : title
                    try require(label.utf8.count<=128 && (!title.isEmpty || label=="Help"),"button-title-bound")
                    buttons.append(label);if title=="Allow" {allows.append(element)}
                }
                let children=(try attr(element,"AXChildren",budget) as? [AXUIElement]) ?? []
                try require(children.count <= 64,"ax-child-bound");for child in children { try walk(child,depth+1) }
            }
            try walk(window,0)
            // Any different prompt is a refusal, not a target guessed by its position.
            try require(promptAllowed(texts:texts,buttons:buttons,fields:fields.count,resource:resource) && allows.count == 1,"wrong-keychain-or-prompt")
            let bounds=try frame(window,budget)
            guard let values=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] else { throw Refusal(code:"windowserver-unavailable") }
            let matches=values.filter { row in
                guard (row[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == owner.pid,
                      (row[kCGWindowLayer as String] as? NSNumber)?.intValue == 1000,
                      let raw=row[kCGWindowBounds as String] as? [String:Any],let box=CGRect(dictionaryRepresentation:raw as CFDictionary) else {return false}
                return box == bounds && (row[kCGWindowIsOnscreen as String] as? NSNumber)?.boolValue == true
            }
            try require(matches.count == 1,"ambiguous-system-window")
            guard let number=matches[0][kCGWindowNumber as String] as? NSNumber,number.int64Value>0 else {throw Refusal(code:"system-window-id")}
            try budget.check();try require(try processFact(owner.pid)==owner && appleCode(owner.pid),"system-owner-changed");try budget.check()
            found.append(Prompt(owner:owner,window:window,field:fields[0],button:allows[0],windowID:number.int64Value,bounds:bounds,texts:texts,buttons:buttons))
        }
    }
    try require(found.count <= 1,"multiple-owned-prompts");return found.first
}
func consent(_ packet: Packet) throws -> [String:Any] {
    guard let target=packet.target,let timing=packet.timing else {throw Refusal(code:"candidate-missing")}
    let started=nowMS(),budget=Budget(timing)
    actionProgress=ActionProgress(lastObservedAt:started);try armDeadline(timing)
    try budget.check();try require(target.uid == getuid() && target.parentPid == getppid() && target.pid != getpid() && matches(target.executableSHA256,"^[a-f0-9]{64}$"),"candidate-parent-owner")
    let first=try processFact(target.pid)
    try require(targetAllowed(first,target,timing.launchAt,started),"candidate-identity")
    let files=try candidateFiles(target);try budget.check();try require(try processFact(target.pid)==first,"candidate-changed")
    try resourceCheck(packet.resource,created:true);_ = try selectionCheck(packet.resource)
    try require(AXIsProcessTrusted(),"ax-not-trusted") // Never request permission.
    let discovery=PromptDiscovery();promptDiscovery=discovery
    let chosen:Prompt=try discoverPrompt(discovery,check:{try budget.check()},read:{
        try resourceCheck(packet.resource,created:true);_ = try selectionCheck(packet.resource)
        try require(try processFact(target.pid) == first,"candidate-changed")
        try require(try candidateFiles(target)==files,"candidate-bytes-changed")
        return try prompt(packet.resource,budget)
    },pause:{usleep(UInt32(min(50,max(1,timing.deadline-nowMS())))*1000)})
    let promptAt=nowMS()
    func revalidate() throws -> Prompt {
        try budget.check();try resourceCheck(packet.resource,created:true);_ = try selectionCheck(packet.resource)
        try require(try processFact(target.pid) == first,"candidate-changed")
        try require(try candidateFiles(target)==files,"candidate-bytes-changed")
        guard let current=try prompt(packet.resource,budget) else {throw Refusal(code:"prompt-disappeared")}
        try require(current.owner == chosen.owner && current.windowID == chosen.windowID && current.bounds == chosen.bounds && CFEqual(current.window,chosen.window) && CFEqual(current.field,chosen.field) && CFEqual(current.button,chosen.button),"prompt-replaced")
        return current
    }
    func controlsReady(_ current:Prompt,_ settableRequired:Bool) throws {
        let role=(try attr(current.field,"AXRole",budget) as? String) ?? "",subrole=(try attr(current.field,"AXSubrole",budget) as? String) ?? ""
        let enabled=(try attr(current.field,"AXEnabled",budget) as? Bool)==true
        try require(secureFieldAllowed(role,subrole,enabled),"secure-field-changed")
        if settableRequired {
            var settable=DarwinBoolean(false);try budget.timeout(current.field)
            let result=AXUIElementIsAttributeSettable(current.field,"AXValue" as CFString,&settable);try budget.check()
            try require(result == .success && settable.boolValue,"secure-field-not-settable")
        }
        try require(try attr(current.button,"AXRole",budget) as? String == "AXButton","allow-role-changed")
        let title=(try attr(current.button,"AXTitle",budget) as? String) ?? ""
        try require(try attr(current.button,"AXEnabled",budget) as? Bool == true,"allow-disabled")
        var values:CFArray?;try budget.timeout(current.button)
        let result=AXUIElementCopyActionNames(current.button,&values);try budget.check()
        guard result == .success,let actions=values as? [String],actions.count<=4 else {throw Refusal(code:"allow-action-unavailable")}
        try require(buttonAllowed(title:title,action:"AXPress",count:actions.filter{$0=="AXPress"}.count),"wrong-button")
    }
    func actionOwners() throws {
        try budget.check();try require(try processFact(target.pid)==first,"candidate-changed-at-action")
        try require(try processFact(chosen.owner.pid)==chosen.owner,"system-owner-changed-at-action")
        let windowPID=try elementPid(chosen.window,budget),fieldPID=try elementPid(chosen.field,budget),buttonPID=try elementPid(chosen.button,budget)
        try require(windowPID==chosen.owner.pid && fieldPID==chosen.owner.pid && buttonPID==chosen.owner.pid,"action-element-owner-changed")
        try budget.check()
    }
    _ = try revalidate()
    try controlsReady(chosen,true);try actionOwners();try budget.timeout(chosen.field)
    try progressEvent("will-call-write");try budget.check();actionProgress?.secureValueWriteAttempts=1
    let fieldResult=AXUIElementSetAttributeValue(chosen.field,"AXValue" as CFString,packet.material as CFString)
    actionProgress?.secureValueWriteReturns=1;actionProgress?.valueWriteResult=fieldResult.rawValue;actionProgress?.secureValueWrites=fieldResult == .success ? 1 : 0
    try progressEvent("returned-write");try require(fieldResult == .success,"secure-field-write-failed");try budget.check()
    _ = try revalidate() // This checks no input value and does not read the secret back.
    try controlsReady(chosen,false);try actionOwners();try budget.timeout(chosen.button)
    try progressEvent("will-call-allow");try budget.check();let actionAt=nowMS();actionProgress?.allowPressAttempts=1
    let actionResult=AXUIElementPerformAction(chosen.button,"AXPress" as CFString)
    actionProgress?.allowPressReturns=1;actionProgress?.pressResult=actionResult.rawValue;actionProgress?.allowPresses=actionResult == .success ? 1 : 0
    try progressEvent("returned-allow");try require(actionResult == .success,"ordinary-allow-failed")
    try budget.check();try require(try processFact(target.pid) == first,"candidate-changed-after-allow")
    try require(try candidateFiles(target)==files,"candidate-bytes-changed-after-allow");try resourceCheck(packet.resource,created:true)
    let selected=try selectionCheck(packet.resource);try budget.check();let completed=nowMS();try require(timeAllowed(timing,completed),"original-shell-deadline")
    return ["schema":1,"kind":kind,"mode":"consent","fixtureOnly":true,"status":"allowed","resource":resourceReceipt(packet.resource),"selection":selected,
        "target":["pid":first.pid,"parentPid":first.parent,"uid":first.uid,"startSeconds":first.startSeconds,"startMicroseconds":first.startMicroseconds,"executablePathSHA256":hash(Data(first.path.utf8)),"executableSHA256":target.executableSHA256],
        "targetRevalidated":true,"resourceOnlyConsent":true,"requestPIDNotProvenByName":true,
        "systemOwner":["pid":chosen.owner.pid,"uid":chosen.owner.uid,"startSeconds":chosen.owner.startSeconds,"startMicroseconds":chosen.owner.startMicroseconds,"bundleID":securityIdentifier,"executablePathSHA256":hash(Data(chosen.owner.path.utf8)),"appleCodeVerified":true,"windowID":chosen.windowID,"bounds":["x":chosen.bounds.minX,"y":chosen.bounds.minY,"width":chosen.bounds.width,"height":chosen.bounds.height]],
        "prompt":["texts":chosen.texts,"buttons":chosen.buttons,"secureFields":1],"discovery":discovery.receipt(),
        "actions":["secureValueWrites":1,"allowPresses":1,"button":"Allow","action":"AXPress","valueWriteResult":fieldResult.rawValue,"pressResult":actionResult.rawValue,"secretReadbacks":0,"alwaysAllowPresses":0,"aclOperations":0,"loginKeychainOperations":0,"permissionRequests":0,"fallbacks":0],
        "timing":["launchAt":timing.launchAt,"deadline":timing.deadline,"helperStartedAt":started,"promptObservedAt":promptAt,"actionAt":actionAt,"completedAt":completed],"secretTransport":"private-pipe"]
}
#endif
func emit(_ value:[String:Any]) throws { let data=try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys]);FileHandle.standardOutput.write(data);FileHandle.standardOutput.write(Data([10])) }
do {
    let args=Array(CommandLine.arguments.dropFirst())
    if args == ["--self-test"] { try emit(["schema":1,"kind":kind,"status":"self-test-passed","selfTests":try selfTest(),"nativeActions":false]) }
    else {
        #if os(macOS)
        try require(args == ["--private-input"],"invalid-arguments")
        let env=ProcessInfo.processInfo.environment
        try require(env["CI"] == "true" && env["GITHUB_ACTIONS"] == "true" && env["RUNNER_OS"] == "macOS" && getuid() > 0 && getuid() == geteuid(),"owned-ci-only")
        alarm(20) // Replaced by the exact remaining original deadline for consent.
        // Darwin's anonymous pipe stat synthesizes mode0660 and the caller UID;
        // these are not filesystem permissions or proof of the pipe's creator.
        // Parent admission and exact resource/candidate identities bind its use.
        var input=stat();try require(fstat(STDIN_FILENO,&input)==0 && input.st_mode & mode_t(S_IFMT)==mode_t(S_IFIFO)
            && input.st_nlink==0 && input.st_uid==getuid(),"private-input-not-owned-fifo")
        var data=Data()
        defer{data.resetBytes(in:0..<data.count)}
        while true { let part=try FileHandle.standardInput.read(upToCount:32769-data.count) ?? Data();if part.isEmpty {break};data.append(part);try require(data.count <= 32768,"private-input-bound") }
        let packet=try JSONDecoder().decode(Packet.self,from:data);try require(inputShape(packet),"private-input-shape")
        let result:[String:Any]
        if packet.mode=="create" {result=try create(packet)} else if packet.mode=="admit" {result=try admit(packet)} else {result=try consent(packet)}
        try emit(result)
        #else
        throw Refusal(code:"native-macos-required")
        #endif
    }
} catch {
    let code=(error as? Refusal)?.code ?? (error is AXReadFailure ? "ax-read-failed" : "private-operation-refused")
    var report:[String:Any] = ["schema":1,"kind":kind,"status":"refused","error":code,"fixtureOnly":true]
    if let failure=error as? AXReadFailure {report["axRead"]=failure.receipt()}
    #if os(macOS)
    if let progress=actionProgress {report["progress"]=progress.receipt(includePhase:true)}
    if let discovery=promptDiscovery {report["discovery"]=discovery.receipt()}
    if let progress=admissionProgress {report["admissionProgress"]=progress}
    #endif
    try? emit(report)
    exit(1)
}
