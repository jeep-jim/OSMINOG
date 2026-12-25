import Foundation
import FoundationModels
import Speech
import Translation

enum MouseError: Error { case unavailable, unsupported, invalid }
struct Request: Decodable {
    let op: String
    let instructions: String?
    let prompt: String?
    let language: String?
    let audioPath: String?
    let text: String?
    let targetLanguage: String?
}
@Generable
struct Proposal {
    @Guide(description: "tool or answer") var kind: String
    @Guide(description: "Name of one allowed tool, only for a tool proposal") var name: String?
    @Guide(description: "Exact window handle, if required") var window: String?
    @Guide(description: "Action name, if required") var action: String?
    @Guide(description: "Exact control handle, if required") var target: String?
    @Guide(description: "Value for a selected action, if required") var value: String?
    @Guide(description: "Search string, if required") var query: String?
    @Guide(description: "Answer for the user, only for answer proposal") var text: String?
}
func localLocale(_ value: String?) -> Locale {
    Locale(identifier: value == "en" ? "en-US" : "ru-RU")
}
func installedTranslation(_ source: String, _ target: String) async -> Bool {
    let a = LanguageAvailability()
    return await a.status(from: Locale.Language(identifier: source), to: Locale.Language(identifier: target)) == .installed
}
func translate(_ text: String, source: String, target: String) async throws -> String {
    guard await installedTranslation(source, target) else { throw MouseError.unavailable }
    // This initializer is specifically for already-installed resources. Do not call prepareTranslation.
    let session = TranslationSession(installedSource: Locale.Language(identifier: source), target: Locale.Language(identifier: target))
    return try await session.translate(text).targetText
}
func recognize(_ url: URL, _ locale: Locale) async throws -> String {
    guard let recognizer = SFSpeechRecognizer(locale: locale), recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else { throw MouseError.unavailable }
    let auth = await withCheckedContinuation { (continuation: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in
        SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
    }
    guard auth == .authorized, recognizer.supportsOnDeviceRecognition else { throw MouseError.unavailable }
    let request = SFSpeechURLRecognitionRequest(url: url)
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = false
    return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<String, Error>) in
        // Some recognition callbacks repeat after a final result. Complete once.
        let lock = NSLock()
        var finished = false
        var task: SFSpeechRecognitionTask?
        task = recognizer.recognitionTask(with: request) { result, error in
            lock.lock()
            if finished { lock.unlock(); return }
            if let error {
                finished = true; lock.unlock()
                continuation.resume(throwing: error)
                task?.cancel()
            } else if let result, result.isFinal {
                finished = true; lock.unlock()
                continuation.resume(returning: result.bestTranscription.formattedString)
                task?.finish()
            } else { lock.unlock() }
        }
    }
}
@main
struct MouseSystemAI {
    static func main() async {
        do {
            let data = FileHandle.standardInput.readDataToEndOfFile()
            guard data.count <= 120_000 else { throw MouseError.invalid }
            let r = try JSONDecoder().decode(Request.self, from: data)
            let model = SystemLanguageModel.default
            var reply: [String: Any] = [:]
            switch r.op {
            case "probe":
                let status: String
                switch model.availability {
                case .available: status = "available"
                case .unavailable(.deviceNotEligible): status = "deviceNotEligible"
                case .unavailable(.appleIntelligenceNotEnabled): status = "appleIntelligenceNotEnabled"
                case .unavailable(.modelNotReady): status = "modelNotReady"
                @unknown default: status = "unavailable"
                }
                let ru = SFSpeechRecognizer(locale: localLocale("ru"))
                let en = SFSpeechRecognizer(locale: localLocale("en"))
                let ruToEn = await installedTranslation("ru", "en")
                let enToRu = await installedTranslation("en", "ru")
                reply = ["status": status, "russianModel": model.supportsLocale(localLocale("ru")),
                         "englishModel": model.supportsLocale(localLocale("en")),
                         "russianSpeech": ru?.supportsOnDeviceRecognition == true && ru?.isAvailable == true,
                         "englishSpeech": en?.supportsOnDeviceRecognition == true && en?.isAvailable == true,
                         "russianTranslation": ruToEn && enToRu]
            case "complete":
                guard case .available = model.availability, let prompt = r.prompt, let instructions = r.instructions,
                      prompt.count <= 8500, instructions.count <= 6000 else { throw MouseError.unavailable }
                let session = LanguageModelSession(model: model) { instructions }
                let response = try await session.respond(generating: Proposal.self) { prompt }
                let p = response.content
                if p.kind == "answer", let answer = p.text {
                    reply = ["kind": "answer", "text": answer]
                } else if p.kind == "tool", let name = p.name {
                    var args: [String: String] = [:]
                    for (key, value) in [("window",p.window),("action",p.action),("target",p.target),("value",p.value),("query",p.query)] {
                        if let value, !value.isEmpty { args[key] = value }
                    }
                    reply = ["kind": "tool", "name": name, "args": args]
                } else { throw MouseError.invalid }
            case "translate":
                guard let text = r.text, text.count <= 12000, let source = r.language, let target = r.targetLanguage,
                      ["ru","en"].contains(source), ["ru","en"].contains(target), source != target else { throw MouseError.invalid }
                reply = ["text": try await translate(text, source: source, target: target)]
            case "recognize":
                guard let audioPath = r.audioPath, let language = r.language, ["ru","en"].contains(language) else { throw MouseError.invalid }
                reply = ["text": try await recognize(URL(fileURLWithPath: audioPath), localLocale(language))]
            default: throw MouseError.invalid
            }
            let output = try JSONSerialization.data(withJSONObject: reply)
            FileHandle.standardOutput.write(output)
        } catch {
            // Do not print prompts, speech or raw framework exceptions.
            FileHandle.standardError.write(Data("Mouse native operation unavailable\n".utf8))
            exit(1)
        }
    }
}
