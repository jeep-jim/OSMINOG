// Separate offline process. The parent owns user consent and the state machine.
// All recognizer operations and protocol replies run on one serial queue.
// Microphone audio stays in bounded memory and is never written to disk.
#import <Foundation/Foundation.h>
#import <AVFoundation/AVFoundation.h>
#import <dispatch/dispatch.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "vosk_api.h"

static const double RATE = 16000.0;
static VoskModel *model;
static VoskRecognizer *decoder;
static NSSet<NSString *> *allowed, *targetActions, *roomTails, *slotTails;
static AVAudioEngine *engine;
static id configurationObserver;
static NSUInteger generation;

static void emit(NSDictionary *line) {
    NSData *data = [NSJSONSerialization dataWithJSONObject:line options:0 error:NULL];
    if (!data || fwrite(data.bytes, 1, data.length, stdout) != data.length ||
        fputc('\n', stdout) == EOF || fflush(stdout) != 0) _exit(1);
}

static void fail(NSString *code) __attribute__((noreturn));
static void fail(NSString *code) {
    emit(@{@"event": @"error", @"code": code});
    _exit(1);
}

static NSDictionary *readCommand(void) {
    char line[131072];
    if (!fgets(line, sizeof(line), stdin)) return nil;
    size_t n = strlen(line);
    if (!n || (line[n - 1] != '\n' && !feof(stdin))) return @{};
    NSData *data = [NSData dataWithBytes:line length:n];
    id value = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
    return [value isKindOfClass:NSDictionary.class] ? value : @{};
}

static BOOL knownPhrase(NSString *s) {
    if (![s isKindOfClass:NSString.class] || !s.length || s.length > 200) fail(@"grammar");
    if ([s isEqualToString:@"[unk]"]) return NO;
    for (NSString *word in [s componentsSeparatedByString:@" "])
        if (!word.length || vosk_model_find_word(model, word.UTF8String) < 0) return NO;
    return YES;
}

static NSSet *knownTails(NSArray *items, NSMutableOrderedSet *phrases) {
    if (![items isKindOfClass:NSArray.class] || items.count > 100) fail(@"targets");
    NSMutableSet *tails = [NSMutableSet set];
    for (NSString *s in items) {
        if (!knownPhrase(s) || [s componentsSeparatedByString:@" "].count != 3) continue;
        [tails addObject:s];
        [phrases addObject:s];
    }
    return [tails copy];
}

// Forward only complete commands with an optional room and window.
static BOOL acceptsTarget(NSString *text) {
    if (!targetActions.count || ![text hasPrefix:@"маус "]) return NO;
    NSMutableArray *words = [[text componentsSeparatedByString:@" "] mutableCopy];
    BOOL room = NO, slot = NO;
    for (int i = 0; i < 2 && words.count >= 5; i++) {
        NSRange last = NSMakeRange(words.count - 3, 3);
        NSString *tail = [[words subarrayWithRange:last] componentsJoinedByString:@" "];
        if (!room && [roomTails containsObject:tail]) room = YES;
        else if (!slot && [slotTails containsObject:tail]) slot = YES;
        else return NO;
        [words removeObjectsInRange:last];
        if ([targetActions containsObject:[words componentsJoinedByString:@" "]]) return YES;
    }
    return NO;
}

static void loadModel(void) {
    if (!model) {
        char binary[PATH_MAX], resolved[PATH_MAX];
        uint32_t capacity = sizeof(binary);
        if (_NSGetExecutablePath(binary, &capacity) || !realpath(binary, resolved)) fail(@"model");
        NSString *dir = [NSString stringWithUTF8String:resolved].stringByDeletingLastPathComponent;
        if (!dir.length) fail(@"model");
        model = vosk_model_new([dir stringByAppendingPathComponent:@"model"].fileSystemRepresentation);
        if (!model) fail(@"model");
    }
}

static void createDecoder(NSArray *commands, NSDictionary *targets) {
    if (![commands isKindOfClass:NSArray.class] || !commands.count || commands.count > 2048)
        fail(@"grammar");
    loadModel();
    // Vosk otherwise drops just the unknown word, turning a multi-word
    // command into a different phrase. Ignore the entire phrase instead.
    NSMutableOrderedSet *phrases = [NSMutableOrderedSet orderedSet];
    // A grammar containing only valid commands forces sound-alikes to match.
    // Give the recognizer common alternatives but never expose them to the parent.
    NSArray *alternatives = [@"мама я дома|мам я дома|макс я дома|маша я дома|мышь я дома|масса я дома|малыш я дома|марс я дома|мау я дома|папа я дома|привет я дома|да я дома|майя я дома|сегодня я дома|завтра я дома|можно я дома|миша я дома|маш я дома|пап я дома|все я дома|уже я дома|мария я дома|машка я дома|наташа я дома|мася я дома|мус я дома|нас я дома|вас я дома|моя я дома|мы я дома|тоже я дома|наш я дома|муж я дома|ты я дома|саша я дома|опять я дома|наша я дома|мы у себя дома|майя дома|я дома|ты дома|можно я останусь дома|я не дома|а у себя дома|маус|привет|я дома уже|я дома один|свой голос|мой голос|твой голос|голосом|голосовое|класс|сегодня|включайся|не активируй ся|активируй|активируется|вставь сюда|не вставь|встань|не открывай|поставь|спасибо|нет|остановись|продолжи|отправь|это не команда|продолжай говорить|сколько сейчас времени|покажи что ты умеешь|не надо|выключи голос|не включай|активировать|остановить|сейчас|маус я дома открой|маус я дома открой вэ ка|повтори|покажи|подскажи|запусти|открой|пожалуйста|не запускать|не открывать|не хочу|давай|колос|волос" componentsSeparatedByString:@"|"];
    for (NSString *s in [commands arrayByAddingObjectsFromArray:alternatives])
        if (knownPhrase(s)) [phrases addObject:s];
    if (!phrases.count) fail(@"grammar");
    // Vosk's grammar can still combine parts of different phrases.
    // Forward complete allow-listed commands only, never partial matches.
    NSMutableSet *accepted = [NSMutableSet setWithArray:phrases.array];
    [accepted intersectSet:[NSSet setWithArray:commands]];
    allowed = [accepted copy];
    targetActions = roomTails = slotTails = nil;
    if (targets) {
        if (![targets isKindOfClass:NSDictionary.class]) fail(@"targets");
        NSArray *base = targets[@"base"];
        if (![base isKindOfClass:NSArray.class] || base.count > commands.count) fail(@"targets");
        NSMutableSet *actions = [NSMutableSet set];
        for (NSNumber *index in base) {
            if (![index isKindOfClass:NSNumber.class] || index.unsignedIntegerValue >= commands.count) fail(@"targets");
            NSString *s = commands[index.unsignedIntegerValue];
            if ([s hasPrefix:@"маус "] && [allowed containsObject:s]) [actions addObject:s];
        }
        targetActions = [actions copy];
        roomTails = knownTails(targets[@"room"], phrases);
        slotTails = knownTails(targets[@"slot"], phrases);
        // Model speech without the call word and common negations as
        // recognition alternatives only. These are never valid commands.
        for (NSString *s in commands) {
            if (![allowed containsObject:s] || ![s hasPrefix:@"маус "] || [s isEqualToString:@"маус я дома"]) continue;
            [phrases addObject:[s substringFromIndex:[@"маус " length]]];
        }
        for (NSString *s in @[@"маус не открывай", @"маус не надо", @"маус не включай",
                             @"маус не запускай", @"маус не сворачивай", @"маус не говори"])
            if (knownPhrase(s)) [phrases addObject:s];
    }
    [phrases addObject:@"[unk]"];
    NSData *data = [NSJSONSerialization dataWithJSONObject:phrases.array options:0 error:NULL];
    NSString *grammar = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (!grammar.length) fail(@"grammar");
    decoder = vosk_recognizer_new_grm(model, (float)RATE, grammar.UTF8String);
    if (!decoder) fail(@"decoder");
}

static void result(const char *json) {
    if (!json) fail(@"decode");
    NSData *data = [NSData dataWithBytes:json length:strlen(json)];
    id root = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
    if (![root isKindOfClass:NSDictionary.class]) fail(@"decode");
    NSString *text = root[@"text"];
    if (![text isKindOfClass:NSString.class] || !text.length || text.length > 256 ||
        (![allowed containsObject:text] && !acceptsTarget(text))) return;
    emit(@{@"event": @"result", @"text": text});
}

static void consume(const short *samples, int count) {
    int endpoint = vosk_recognizer_accept_waveform_s(decoder, samples, count);
    if (endpoint < 0) fail(@"decode");
    if (endpoint > 0) result(vosk_recognizer_result(decoder));
}

static void convertBuffer(AVAudioConverter *converter, AVAudioPCMBuffer *source) {
    double size = ceil(RATE * source.frameLength / source.format.sampleRate) + 256.0;
    if (size < 1 || size > 64000) fail(@"format");
    AVAudioPCMBuffer *out = [[AVAudioPCMBuffer alloc] initWithPCMFormat:converter.outputFormat
                                                        frameCapacity:(AVAudioFrameCount)size];
    if (!out) fail(@"format");
    __block BOOL fed = NO;
    NSError *error = nil;
    AVAudioConverterOutputStatus status =
        [converter convertToBuffer:out error:&error withInputFromBlock:
            ^AVAudioBuffer *(AVAudioPacketCount requested, AVAudioConverterInputStatus *state) {
                if (fed) {
                    *state = AVAudioConverterInputStatus_NoDataNow;
                    return nil;
                }
                fed = YES;
                *state = AVAudioConverterInputStatus_HaveData;
                return source;
            }];
    if (status == AVAudioConverterOutputStatus_Error || error || !out.int16ChannelData)
        fail(@"conversion");
    if (out.frameLength) consume(out.int16ChannelData[0], (int)out.frameLength);
}

static void startInput(NSArray *grammar, NSDictionary *targets) {
    if (engine || decoder) fail(@"state");
    if ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] != AVAuthorizationStatusAuthorized)
        fail(@"permission");
    createDecoder(grammar, targets);
    engine = [AVAudioEngine new];
    AVAudioInputNode *input = engine.inputNode;
    AVAudioFormat *source = [input outputFormatForBus:0];
    if (!input || !source.channelCount || !(source.sampleRate >= 8000)) fail(@"device");
    AVAudioFormat *target = [[AVAudioFormat alloc] initWithCommonFormat:AVAudioPCMFormatInt16
                                                           sampleRate:RATE channels:1 interleaved:NO];
    AVAudioConverter *converter = [[AVAudioConverter alloc] initFromFormat:source toFormat:target];
    if (!converter) fail(@"format");
    NSUInteger epoch = ++generation;
    dispatch_semaphore_t slots = dispatch_semaphore_create(8);
    [input installTapOnBus:0 bufferSize:2048 format:source block:^(AVAudioPCMBuffer *buffer, AVAudioTime *time) {
        @autoreleasepool {
            if (dispatch_semaphore_wait(slots, DISPATCH_TIME_NOW)) {
                // Never recognize a clipped command or stall the audio thread.
                _exit(2);
            }
            AVAudioPCMBuffer *copy = [buffer copy];
            dispatch_async(dispatch_get_main_queue(), ^{
                @autoreleasepool {
                    if (epoch == generation && decoder) {
                        if (!copy) fail(@"buffer");
                        convertBuffer(converter, copy);
                    }
                    dispatch_semaphore_signal(slots);
                }
            });
        }
    }];
    NSError *error = nil;
    [engine prepare];
    if (![engine startAndReturnError:&error]) fail(@"capture");
    configurationObserver = [NSNotificationCenter.defaultCenter
        addObserverForName:AVAudioEngineConfigurationChangeNotification object:engine queue:nil
        usingBlock:^(NSNotification *note) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (generation == epoch) fail(@"device");
            });
        }];
    emit(@{@"event": @"ready"});
}

static void pauseInput(void) {
    ++generation;
    if (configurationObserver) {
        [NSNotificationCenter.defaultCenter removeObserver:configurationObserver];
        configurationObserver = nil;
    }
    if (engine) {
        [engine.inputNode removeTapOnBus:0];
        [engine stop];
        engine = nil;
    }
    if (decoder) {
        vosk_recognizer_free(decoder);
        decoder = NULL;
        allowed = targetActions = roomTails = slotTails = nil;
    }
}

static void dispatchCommand(NSDictionary *command) {
    NSString *op = command[@"op"];
    @try {
        if (!command || [@"stop" isEqual:op]) {
            pauseInput();
            _exit(0);
        } else if ([@"pause" isEqual:op]) {
            pauseInput();
            emit(@{@"event": @"paused"});
        } else if ([@"start" isEqual:op] || [@"resume" isEqual:op]) {
            startInput(command[@"grammar"], command[@"targets"]);
        } else {
            fail(@"command");
        }
    } @catch (NSException *exception) {
        fail(@"capture");
    }
}

static int checkPCM(const char *name) {
    NSDictionary *start = readCommand();
    if (![@"start" isEqual:start[@"op"]]) fail(@"command");
    createDecoder(start[@"grammar"], start[@"targets"]);
    FILE *file = fopen(name, "rb");
    if (!file) fail(@"fixture");
    emit(@{@"event": @"ready"});
    short samples[1600];
    size_t count = 0, n;
    while ((n = fread(samples, sizeof(short), 1600, file))) {
        count += n;
        if (count > 16000 * 300) fail(@"fixture");
        @autoreleasepool { consume(samples, (int)n); }
    }
    if (!count || ferror(file)) fail(@"fixture");
    fclose(file);
    result(vosk_recognizer_final_result(decoder));
    vosk_recognizer_free(decoder);
    vosk_model_free(model);
    return 0;
}

// Recorded Russian speech for Mouse AI, using the existing packaged Vosk
// model. Separate from the wake-word recognizer; never captures the mic.
static void appendDictation(NSMutableArray<NSString *> *parts, const char *json) {
    if (!json) return;
    NSData *bytes = [NSData dataWithBytes:json length:strlen(json)];
    NSDictionary *doc = [NSJSONSerialization JSONObjectWithData:bytes options:0 error:nil];
    if (![doc isKindOfClass:NSDictionary.class]) return;
    NSString *text = doc[@"text"];
    if ([text isKindOfClass:NSString.class] && text.length) [parts addObject:text];
}
static int transcribePCM(const char *name) {
    loadModel();
    VoskRecognizer *r = vosk_recognizer_new(model, (float)RATE);
    if (!r) fail(@"decoder");
    FILE *fp = fopen(name, "rb");
    if (!fp) fail(@"fixture");
    NSMutableArray<NSString *> *parts = [NSMutableArray array];
    short samples[1600];
    size_t total = 0, n;
    while ((n = fread(samples, sizeof(short), 1600, fp))) {
        total += n;
        if (total > 16000 * 31) fail(@"length");
        if (vosk_recognizer_accept_waveform_s(r, samples, (int)n) > 0) appendDictation(parts, vosk_recognizer_result(r));
    }
    if (!total || ferror(fp)) fail(@"fixture");
    fclose(fp);
    appendDictation(parts, vosk_recognizer_final_result(r));
    vosk_recognizer_free(r);
    vosk_model_free(model);
    NSString *text = [parts componentsJoinedByString:@" "];
    emit(@{@"event":@"transcript", @"text":text});
    return 0;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        vosk_set_log_level(-1);
        if (argc == 3 && !strcmp(argv[1], "--test-pcm")) return checkPCM(argv[2]);
        if (argc == 3 && !strcmp(argv[1], "--transcribe-pcm")) return transcribePCM(argv[2]);
        if (argc != 1) fail(@"arguments");
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
            for (;;) {
                @autoreleasepool {
                    NSDictionary *command = readCommand();
                    dispatch_sync(dispatch_get_main_queue(), ^{
                        @autoreleasepool { dispatchCommand(command); }
                    });
                }
            }
        });
        dispatch_main();
    }
}

