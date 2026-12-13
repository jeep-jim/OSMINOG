// Windows x64 offline local voice. Consent, lock state and incognito are owned
// by the parent. Opening this helper alone does not open the recording device.
using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Threading;

internal static class Listen {
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    static readonly Stream Input = Console.OpenStandardInput();
    static readonly Stream Output = Console.OpenStandardOutput();
    static readonly IntPtr Zero = IntPtr.Zero;
    static IntPtr model, decoder;
    static readonly HashSet<string> Allowed = new HashSet<string>(StringComparer.Ordinal);
    static readonly HashSet<string> TargetActions = new HashSet<string>(StringComparer.Ordinal);
    static readonly HashSet<string> RoomTails = new HashSet<string>(StringComparer.Ordinal);
    static readonly HashSet<string> SlotTails = new HashSet<string>(StringComparer.Ordinal);
    const string Call = "маус ";
    static string failure = "command";
    const int Rate = 16000, Block = 3200;

    [DataContract] sealed class Command {
        [DataMember] public string op;
        [DataMember] public string[] grammar;
        [DataMember] public Targets targets;
    }
    [DataContract] sealed class Targets {
        [DataMember(Name="base")] public int[] Base;
        [DataMember] public string[] room;
        [DataMember] public string[] slot;
    }
    [DataContract] sealed class Result {
        [DataMember] public string text;
    }
    [DataContract] sealed class Reply {
        [DataMember(Name="event")] public string Kind;
        [DataMember(Name="text", EmitDefaultValue=false)] public string Text;
        [DataMember(Name="code", EmitDefaultValue=false)] public string Code;
    }
    static T Parse<T>(byte[] bytes) {
        using (var stream = new MemoryStream(bytes))
            return (T)new DataContractJsonSerializer(typeof(T)).ReadObject(stream);
    }
    static byte[] Encode(object value) {
        using (var stream = new MemoryStream()) {
            new DataContractJsonSerializer(value.GetType()).WriteObject(stream, value);
            return stream.ToArray();
        }
    }
    static void Emit(string kind, string text = null, string code = null) {
        byte[] bytes = Encode(new Reply { Kind=kind, Text=text, Code=code });
        Output.Write(bytes, 0, bytes.Length);
        Output.WriteByte(10);
        Output.Flush();
    }
    static Command ReadCommand() {
        using (var line = new MemoryStream()) {
            for (;;) {
                int b = Input.ReadByte();
                if (b < 0) return null;
                if (b == 10) break;
                if (line.Length >= 131071) throw new InvalidDataException();
                line.WriteByte((byte)b);
            }
            return Parse<Command>(line.ToArray());
        }
    }

    [DllImport("kernel32.dll")] static extern bool SetDefaultDllDirectories(uint flags);
    const string Dll = "libvosk.dll";
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern void vosk_set_log_level(int level);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern IntPtr vosk_model_new(byte[] path);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern void vosk_model_free(IntPtr m);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern int vosk_model_find_word(IntPtr m, byte[] word);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern IntPtr vosk_recognizer_new_grm(IntPtr m, float rate, byte[] grammar);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern void vosk_recognizer_free(IntPtr r);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern int vosk_recognizer_accept_waveform(IntPtr r, byte[] data, int length);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern IntPtr vosk_recognizer_result(IntPtr r);
    [DllImport(Dll, CallingConvention=CallingConvention.Cdecl)] static extern IntPtr vosk_recognizer_final_result(IntPtr r);

    // Match the Mac vocabulary and confusables. Filter out a whole phrase if
    // any word is unknown to avoid turning it into a different command.
    const string Alternatives = "мама я дома|мам я дома|макс я дома|маша я дома|мышь я дома|масса я дома|малыш я дома|марс я дома|мау я дома|папа я дома|привет я дома|да я дома|майя я дома|сегодня я дома|завтра я дома|можно я дома|миша я дома|маш я дома|пап я дома|все я дома|уже я дома|мария я дома|машка я дома|наташа я дома|мася я дома|мус я дома|нас я дома|вас я дома|моя я дома|мы я дома|тоже я дома|наш я дома|муж я дома|ты я дома|саша я дома|опять я дома|наша я дома|мы у себя дома|майя дома|я дома|ты дома|можно я останусь дома|я не дома|а у себя дома|маус|привет|я дома уже|я дома один|свой голос|мой голос|твой голос|голосом|голосовое|класс|сегодня|включайся|не активируй ся|активируй|активируется|вставь сюда|не вставь|встань|не открывай|поставь|спасибо|нет|остановись|продолжи|отправь|это не команда|продолжай говорить|сколько сейчас времени|покажи что ты умеешь|не надо|выключи голос|не включай|активировать|остановить|сейчас|маус я дома открой|маус я дома открой вэ ка|повтори|покажи|подскажи|запусти|открой|пожалуйста|не запускать|не открывать|не хочу|давай|колос|волос";
    const string Negations = "маус не открывай|маус не надо|маус не включай|маус не запускай|маус не сворачивай|маус не говори";
    static bool KnownPhrase(string phrase) {
        if (String.IsNullOrEmpty(phrase) || phrase.Length > 200 || phrase.IndexOf('\0') >= 0)
            throw new InvalidDataException();
        if (phrase == "[unk]") return false;
        foreach (string word in phrase.Split(' ')) {
            if (word.Length == 0 || vosk_model_find_word(model, Utf8.GetBytes(word+"\0")) < 0)
                return false;
        }
        return true;
    }
    static void KnownTails(string[] items, HashSet<string> tails, Action<string> addPhrase) {
        if (items == null || items.Length > 100) throw new InvalidDataException();
        foreach (string tail in items) {
            if (!KnownPhrase(tail) || tail.Split(' ').Length != 3) continue;
            tails.Add(tail);
            addPhrase(tail);
        }
    }
    // Vosk may join any parts of the grammar. Strip at most one room and
    // one window, in either order, and require an exact addressed base.
    static bool AcceptsTarget(string text) {
        if (TargetActions.Count == 0 || !text.StartsWith(Call, StringComparison.Ordinal)) return false;
        string[] words = text.Split(' ');
        bool room = false, slot = false;
        int count = words.Length;
        for (int i = 0; i < 2 && count >= 5; ++i) {
            count -= 3;
            string tail = String.Join(" ", words, count, 3);
            if (!room && RoomTails.Contains(tail)) room = true;
            else if (!slot && SlotTails.Contains(tail)) slot = true;
            else return false;
            if (TargetActions.Contains(String.Join(" ", words, 0, count))) return true;
        }
        return false;
    }
    static void Begin(string[] commands, Targets targets) {
        failure = "grammar";
        if (decoder != Zero || commands == null || commands.Length == 0 || commands.Length > 2048)
            throw new InvalidDataException();
        if (model == Zero) {
            failure = "model";
            vosk_set_log_level(-1);
            // Keep native narrow paths ASCII even in a Cyrillic user directory.
            model = vosk_model_new(Utf8.GetBytes("model\0"));
            if (model == Zero) throw new InvalidDataException();
        }
        failure = "grammar";
        var phrases = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        Action<string> addPhrase = delegate(string s) { if (seen.Add(s)) phrases.Add(s); };
        foreach (string phrase in commands) {
            if (!KnownPhrase(phrase)) continue;
            if (targets != null && !phrase.StartsWith(Call, StringComparison.Ordinal)) continue;
            Allowed.Add(phrase);
            addPhrase(phrase);
        }
        if (Allowed.Count == 0) throw new InvalidDataException();
        foreach (string s in Alternatives.Split('|')) if (KnownPhrase(s)) addPhrase(s);
        if (targets != null) {
            failure = "targets";
            if (targets.Base == null || targets.Base.Length > commands.Length) throw new InvalidDataException();
            // Indices refer to the original array, including skipped words
            // and the spellings with е/ё. Never expand a Cartesian product.
            foreach (int index in targets.Base) {
                if (index < 0 || index >= commands.Length) throw new InvalidDataException();
                if (Allowed.Contains(commands[index])) TargetActions.Add(commands[index]);
            }
            KnownTails(targets.room, RoomTails, addPhrase);
            KnownTails(targets.slot, SlotTails, addPhrase);
            // Natural speech and negations are acoustic alternatives only.
            foreach (string s in commands)
                if (Allowed.Contains(s) && s != "маус я дома") addPhrase(s.Substring(Call.Length));
            foreach (string s in Negations.Split('|')) if (KnownPhrase(s)) addPhrase(s);
        }
        failure = "grammar";
        phrases.Add("[unk]");
        byte[] grammar = Encode(phrases.ToArray());
        Array.Resize(ref grammar, grammar.Length + 1);
        failure = "decoder";
        decoder = vosk_recognizer_new_grm(model, Rate, grammar);
        if (decoder == Zero) throw new InvalidDataException();
    }
    static void End() {
        Allowed.Clear();
        TargetActions.Clear();
        RoomTails.Clear();
        SlotTails.Clear();
        if (decoder != Zero) { vosk_recognizer_free(decoder); decoder = Zero; }
    }
    static void Accept(IntPtr ptr) {
        if (ptr == Zero) throw new InvalidDataException();
        int n = 0;
        while (n < 65536 && Marshal.ReadByte(ptr,n) != 0) ++n;
        if (n == 65536) throw new InvalidDataException();
        byte[] bytes = new byte[n];
        Marshal.Copy(ptr, bytes, 0, n);
        string text = Parse<Result>(bytes).text;
        if (!String.IsNullOrEmpty(text) && text.Length <= 256 && (Allowed.Contains(text) || AcceptsTarget(text)))
            Emit("result",text);
    }
    static void Consume(byte[] pcm, int bytes) {
        failure = "decode";
        if (bytes <= 0 || bytes > pcm.Length || bytes % 2 != 0) throw new InvalidDataException();
        int endpoint = vosk_recognizer_accept_waveform(decoder, pcm, bytes);
        if (endpoint < 0) throw new InvalidDataException();
        if (endpoint > 0) Accept(vosk_recognizer_result(decoder));
    }
    static void Fixture(string path) {
        Command cmd = ReadCommand();
        if (cmd == null || cmd.op != "start") throw new InvalidDataException();
        Begin(cmd.grammar, cmd.targets);
        failure = "fixture";
        using (var file = File.OpenRead(path)) {
            if (file.Length <= 0 || file.Length > 2 * Rate * 300 || file.Length % 2 != 0)
                throw new InvalidDataException();
            Emit("ready");
            byte[] pcm = new byte[Block];
            int count;
            while ((count=file.Read(pcm,0,Block)) != 0) Consume(pcm,count);
            Accept(vosk_recognizer_final_result(decoder));
        }
    }

    // WinMM uses the default input mapper, requesting 16 kHz signed mono PCM.
    // A single consumer owns Vosk and the ring. Reset discards partial speech
    // and returns all queued buffers before acknowledging a pause.
    [StructLayout(LayoutKind.Sequential, Pack=2)] struct WaveFormat {
        public ushort tag, channels;
        public uint rate, bytesPerSecond;
        public ushort align, bits, extra;
    }
    [StructLayout(LayoutKind.Sequential)] struct Header {
        public IntPtr data;
        public uint size, recorded;
        public UIntPtr user;
        public uint flags, loops;
        public IntPtr next;
        public UIntPtr reserved;
    }
    const string WinMM = "winmm.dll";
    [DllImport(WinMM)] static extern uint waveInOpen(out IntPtr handle, uint device, ref WaveFormat fmt, IntPtr callback, IntPtr instance, uint flags);
    [DllImport(WinMM)] static extern uint waveInPrepareHeader(IntPtr handle, IntPtr h, uint size);
    [DllImport(WinMM)] static extern uint waveInUnprepareHeader(IntPtr handle, IntPtr h, uint size);
    [DllImport(WinMM)] static extern uint waveInAddBuffer(IntPtr handle, IntPtr h, uint size);
    [DllImport(WinMM)] static extern uint waveInStart(IntPtr handle);
    [DllImport(WinMM)] static extern uint waveInReset(IntPtr handle);
    [DllImport(WinMM)] static extern uint waveInClose(IntPtr handle);
    sealed class Capture : IDisposable {
        internal readonly AutoResetEvent Audio = new AutoResetEvent(false);
        readonly IntPtr[] ring = new IntPtr[8];
        readonly byte[] samples = new byte[Block];
        static readonly uint Size = (uint)Marshal.SizeOf(typeof(Header));
        IntPtr device;
        int head, prepared;
        static void Check(uint error) {
            if (error != 0) throw new IOException();
        }
        internal void Open() {
            failure = "device";
            WaveFormat fmt = new WaveFormat {tag=1, channels=1, rate=Rate, bytesPerSecond=2*Rate, align=2, bits=16};
            Check(waveInOpen(out device, UInt32.MaxValue, ref fmt, Audio.SafeWaitHandle.DangerousGetHandle(), Zero, 0x50000));
            for (int i=0;i<ring.Length;++i) {
                ring[i] = Marshal.AllocHGlobal((int)Size + Block);
                Header h = new Header { data=IntPtr.Add(ring[i],(int)Size), size=Block };
                Marshal.StructureToPtr(h, ring[i], false);
                Check(waveInPrepareHeader(device, ring[i], Size));
                ++prepared;
                Check(waveInAddBuffer(device, ring[i], Size));
            }
            Check(waveInStart(device));
        }
        Header Get(int index) { return (Header)Marshal.PtrToStructure(ring[index],typeof(Header)); }
        internal void Drain(WaitHandle control) {
            while (!control.WaitOne(0)) {
                failure = "capture";
                Header h = Get(head);
                if ((h.flags & 1) == 0) return;
                // Never continue a command across an input overrun.
                if ((Get((head+ring.Length-1)%ring.Length).flags & 1) != 0 || h.recorded != Block)
                    throw new IOException();
                Marshal.Copy(h.data,samples,0,Block);
                Check(waveInAddBuffer(device,ring[head],Size));
                head=(head+1)%ring.Length;
                Consume(samples,Block);
            }
        }
        public void Dispose() {
            if (device != Zero) {
                Check(waveInReset(device));
                for (int i=0;i<prepared;++i) Check(waveInUnprepareHeader(device,ring[i],Size));
                Check(waveInClose(device));
                device=Zero;
            }
            foreach (IntPtr b in ring) if (b != Zero) Marshal.FreeHGlobal(b);
            Audio.Dispose();
        }
    }
    static void Live() {
        Capture capture = null;
        var control = new ManualResetEvent(false);
        var consumed = new AutoResetEvent(false);
        Command incoming = null;
        Thread reader = new Thread(delegate() {
            for (;;) {
                try { incoming=ReadCommand(); }
                catch { incoming = new Command {op="invalid"}; }
                control.Set();
                consumed.WaitOne();
            }
        });
        reader.IsBackground = true;
        reader.Start();
        try {
            for (;;) {
                if (capture != null) {
                    int index = WaitHandle.WaitAny(new WaitHandle[] {control,capture.Audio},5000);
                    if (index == WaitHandle.WaitTimeout) { failure="device"; throw new IOException(); }
                    if (index == 1) { capture.Drain(control); continue; }
                } else control.WaitOne();
                Command cmd=incoming;
                control.Reset();
                failure="command";
                if (cmd==null || cmd.op=="stop") return;
                if (cmd.op=="pause") {
                    if (capture!=null) { capture.Dispose(); capture=null; }
                    End();
                    Emit("paused");
                } else if ((cmd.op=="start" || cmd.op=="resume") && capture==null) {
                    Begin(cmd.grammar, cmd.targets);
                    capture=new Capture();
                    capture.Open();
                    Emit("ready");
                } else throw new InvalidDataException();
                consumed.Set();
            }
        } finally {
            if (capture!=null) capture.Dispose();
        }
    }

    // Plain text only. Return nonzero if there is no local Russian voice so
    // Mouse can display the greeting without switching to an unrelated voice.
    static int Say() {
        byte[] data = new byte[4097];
        int n=0, read;
        while (n<data.Length && (read=Input.Read(data,n,data.Length-n))>0) n+=read;
        if (n==0 || n>=data.Length) return 2;
        string phrase=Utf8.GetString(data,0,n).Trim();
        if (phrase.Length==0 || phrase.IndexOf('\0')>=0) return 2;
        dynamic speaker = Activator.CreateInstance(Type.GetTypeFromProgID("SAPI.SpVoice",true));
        dynamic voices = speaker.GetVoices("Language=419","");
        if (voices.Count==0) return 3;
        speaker.Voice=voices.Item(0);
        speaker.Speak(phrase,16); // SVSFIsNotXML
        return 0;
    }
    [STAThread]
    static int Main(string[] args) {
        bool say = args.Length==1 && args[0]=="--say";
        try {
            if (!SetDefaultDllDirectories(0xA00)) throw new IOException(); // Application directory + System32
            Directory.SetCurrentDirectory(AppDomain.CurrentDomain.BaseDirectory);
            if (say) return Say();
            if (args.Length==2 && args[0]=="--test-pcm") Fixture(args[1]);
            else if (args.Length==0) Live();
            else throw new InvalidDataException();
            return 0;
        } catch {
            if (!say) Emit("error",null,failure);
            return 1;
        } finally {
            End();
            if (model!=Zero) vosk_model_free(model);
        }
    }
}
