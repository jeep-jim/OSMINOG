# Mouse и голосовые сообщения Telegram

13 декабря 2026 года, Красноярск. Запрошен тест короткой реплики ИИ с обычным отображением голосового сообщения и волны. Выбран только собственный чат «Избранное». Отправка клиентам в этот тест не входит. Для дальнейшей работы с клиентом владелец указал условие согласия собеседника.

## Что проверено

В текущем подключении Mouse доступна отправка текста в Telegram Web. Средства передать синтезированный звук в поле записи нет. Исходная опубликованная версия Mac для сверки кода — [6.0.84](https://github.com/jeep-jim/OSMINOG/blob/ae5909f5c833692935475f5368928f171288e8b8/desktop/mouse-home-controls.cjs). Номер запущенного клиента этим не подтверждается.

Проба с отдельным синтетическим русским голосом (Piper, ru_RU-dmitri-medium), без записи микрофона и разговора ChatGPT. Аудио перекодировано в Ogg/Opus, моно, 48 кГц. Локально проверены распознавание, тип голосового, длительность 7 секунд, адресат InputPeerSelf, пустая подпись и сохранность 96 отсчётов волны при сериализации и обратном чтении. Проверка отвергла изменение последнего бита и MP3 на входе узкого теста Ogg. Загруженный файл Telegram имитируется. Отправки, подтверждения сервера и проверки воспроизведения на телефоне не было. Запуска CI и нового выпуска Mouse нет. Личные материалы в репозиторий не включены.

## Следующий шаг

Реализовать передачу готового звука через разрешённый пользователем способ отправки. Проверять тип и адресата на стороне клиента. Первый тест ограничить «Избранным», сверить результат с сервером и на телефоне. При неопределённом исходе исключить повторную отправку. До подключения не трактовать подготовку файла или нажатие микрофона как успешную доставку.

[Адресат](https://core.telegram.org/api/saved-messages) · [Тип и волна](https://core.telegram.org/constructor/documentAttributeAudio) · [Отправка медиа](https://core.telegram.org/method/messages.sendMedia) · [Условия ChatGPT Voice, раздел 8](https://openai.com/policies/service-terms/)

## Воспроизводимая проверка без входа и сети

Для собственного короткого тестового файла нужны Python 3.12, Telethon 1.44.0, ffmpeg и ffprobe. Сохранить код как probe.py и запустить `python3 probe.py sample.ogg`. Клиент Telegram не создаётся.

```python
"""Exercise Telegram voice-note serialization offline. No client, network or account."""
from pathlib import Path
import sys, subprocess, json, array, math, hashlib
from telethon import types, functions, utils
from telethon.extensions import BinaryReader

def check(ok, label):
    if not ok:
        raise RuntimeError(label)

def probe(p):
    blob = p.read_bytes()
    check(1000<len(blob)<512*1024 and blob[:4]==b'OggS' and b'OpusHead' in blob[:90],'voice test needs a short Ogg/Opus clip')
    stream = json.loads(subprocess.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-show_streams','-of','json', str(p)]))['streams']
    check(len(stream)==1 and stream[0]['codec_name']=='opus' and stream[0]['channels']==1,'one mono Opus stream required')
    data = subprocess.check_output(['ffmpeg','-nostdin','-loglevel','error','-protocol_whitelist','file','-i',str(p),'-t','31','-ar','48000','-ac','1','-f','s16le','pipe:1'])
    pcm=array.array('h',data)
    if sys.byteorder == 'big':
        pcm.byteswap()
    check(48000 < len(pcm) < 30 * 48000, '1 to 30 s only for this offline check')
    # 96 samples give exactly 60 bytes, without extra padding samples.
    peaks=[max(map(abs,pcm[len(pcm)*i//96:len(pcm)*(i+1)//96])) for i in range(96)]
    check(max(peaks)>2000,'silence')
    samples=bytes(round(31*math.sqrt(x/max(peaks))) for x in peaks)
    encoded=utils.encode_waveform(samples)
    duration=round(len(pcm)/48000)
    # Upload is simulated. This file handle is not valid on Telegram servers.
    dummy=types.InputFile(id=1,parts=1,name='voice.ogg',md5_checksum=hashlib.md5(blob,usedforsecurity=False).hexdigest())
    attr=types.DocumentAttributeAudio(duration=duration,voice=True,waveform=encoded)
    media=types.InputMediaUploadedDocument(file=dummy,mime_type='audio/ogg',attributes=[attr])
    req=functions.messages.SendMediaRequest(peer=types.InputPeerSelf(),media=media,message='',random_id=1)
    wire=bytes(req)
    with BinaryReader(wire) as reader:
        parsed=reader.tgread_object()
    check(type(parsed)==type(req) and type(parsed.peer) is types.InputPeerSelf,'wrong target')
    check(not parsed.message and not parsed.clear_draft and not parsed.send_as and not parsed.reply_to, 'not an independent self note')
    check(not parsed.media.force_file and parsed.media.mime_type=='audio/ogg','document mode')
    a,=parsed.media.attributes
    check(type(a) is types.DocumentAttributeAudio and a.voice is True and a.duration==duration,'voice metadata')
    # Decode each five-bit sample independently, including the very last one.
    def unpack(payload):
        check(len(payload)==60,'waveform length')
        bits=int.from_bytes(payload,byteorder='little')
        return bytes((bits>>(5*i))&31 for i in range(96))
    ramp=bytes(range(32))*3
    check(unpack(utils.encode_waveform(ramp))==ramp,'known waveform vector')
    check(unpack(a.waveform)==samples,'waveform')
    altered=bytearray(a.waveform)
    altered[-1]^=128
    check(unpack(altered)!=samples,'last bit must be checked')
    print(json.dumps(dict(offline=True, sent=False, duration=duration, voice=a.voice, target=type(parsed.peer).__name__, waveform=len(samples), packed_bytes=len(encoded), sha256=hashlib.sha256(blob).hexdigest())))
if __name__=='__main__':
    probe(Path(sys.argv[1]).resolve(strict=True))
```
