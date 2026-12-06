# Mouse Android 6.0.62 — публикация

## Опубликовано

**Mouse Android 6.0.62/code662 опубликован 06.12.2026 в23:36:06 KRAT.** Source, signed preparation и весь publication workflow завершились SUCCESS; сайт проверен до23:41:32 KRAT. [Скачать APK с mouse.black](https://mouse.black/downloads/Mouse-Home-6.0.62-Android.apk).

Только Android6.0.62/code662, пакет `black.mouse.home`, прежний signer. [Поручение и полная история, включая исходные отказы](https://github.com/jeep-jim/OSMINOG/blob/0594914c7bf36b3c24127d4a962067a37d8a527b/docs/desktop/2026-12-06-mouse662-interface.md) сохранены на неизменяемом Source25. [Итоговый audit](evidence/mouse662-final-publication.json) содержит фактические API, archive/member bindings, public receipts и независимые проверки.

## Что изменено

- Страница продолжается под поиском и боковыми кнопками; у физических краёв — переход к цвету фона без размытия. Запас прокрутки позволяет поднять последние ссылки сайта выше поиска.
- Комнаты перелистываются свайпами; края сетки выровнены, отступ под комнатами увеличен. Комнаты, окна, поиск и боковые кнопки используют согласованное стекло; верхние значки и норка учитывают тему.
- У поисковых логотипов убраны квадратные подложки, у стандартной пиксельной мыши — круг. Собственные кнопки не затемняются при нажатии; фокус с клавиатуры сохранён.
- Фоновая медиаслужба Android и MediaSession поддерживают начатое аудио при смене окон/комнат, сворачивании и блокировке. Добавлены системные pause/play; названия приватных страниц скрыты в медиауведомлении.
- В другом окне и в Доме доступен стеклянный мини-плеер: источник, пауза, остановка и поддерживаемые сайтом переключение треков/перемотка. Источник в плеере или системной карточке возвращает в его открытое окно и комнату без повторной загрузки страницы.
- Настройки содержат переход к системным параметрам фоновой работы и батареи.

## Подтверждённые source и signed preparation

| Этап | Факт |
| --- | --- |
| Source25 | `0594914c7bf36b3c24127d4a962067a37d8a527b`; [run47664164687/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47664164687) — SUCCESS; все21 native группы завершены, `failedStages=[]` |
| Source jobs | Build `146128273249`, native `146130073992`; точные unsigned/native/Flash-layout архивы проверены по provenance, полным member maps и исходным acceptance readers |
| Подготовка подписи | `7bdc8906dad322c2a80dd8e20b05c953e5c0d7c4`; [run47668952889/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47668952889) — SUCCESS; job `146143942538` |
| Подготовленный artifact | `15997750341`, `mouse-home62-signed-preflight-1`;318844254B, SHA256 `d01f9041fb977e27b413664bc3c7fd420b8636acafb99bbc62a5da9ca3a0130f`;920 members/346385669B после распаковки |
| Финальный publisher | `e1f3613c64133f9075d34e835885e8cbea4e4a8b`; [run47673021334/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47673021334) — SUCCESS, все3jobs |

Подписан замороженный unsigned APK без пересборки; содержимое APK после подписи совпало с исходным. Приняты реальный запуск подписанного пакета на API36 AVD, onboarding/restart и обновление опубликованного production661 до662. Sealed preparation имеет `published=false`, `feedAdvanced=false`: её PASS сам по себе не является публикацией.

| Опубликованный APK | Проверенные bytes |
| --- | --- |
| APK | `Mouse-Home-6.0.62-Android.apk` |
| Размер | **272947606B** |
| SHA256 | `2e068bbe0835602e5c795eab071195880c708a0c46932edd374cba1f52b8669c` |
| Signer SHA256 | `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf` |

## Реальное signed661→662 обновление

На отдельном пустом API36 AVD установлен точный публичный6.0.61, затем этот подписанный662 через `adb install -r`. Сохранены UID10150, каталог данных и время первой установки. Старый процесс2624 остановлен с пустым `pidof`; последующий PID4933 записан в receipt. Сохранены оба исходных window UUID, названия и URL, активная страницаB, закладкаA, тёмная тема и English. Обе страницы после обновления показали `Restored … OK`; onboarding не повторился.

Исходный HTTP журнал содержит13 последовательных событий: seedA/B, единственную необратимую границу5 и четыре принятых post-boundary отчёта. Все четыре возвращённые HTML-страницы только читают localStorage; `setCookie=false`, записей localStorage после границы нет. Отчёты несут прежние cookie и stored value. Проверены исходные XML и шесть оригинальных PNG, runtime-errors пуст.

Независимый scoped review:43 raw files,16474B JSON, SHA256 `50e692c9eec995a14bad55d2a00ad23047f4515743a01105c260253fead51eb2`. Проверка относится к CI/AVD и не подтверждает физический телефон/TV, YouTube на TECNO или применение in-app updater в production61→62 сценарии.

## Фактическая публикация и сайт

| Проверка | Подтверждённый результат |
| --- | --- |
| Publication | Run47673021334/1 SUCCESS; preflight146156313746, publisher146156861518, website146159672026 — SUCCESS; последний job завершён16:41:32 UTC/23:41:32 KRAT |
| Release | [471349835 / mouse-home-android-v6.0.62](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/mouse-home-android-v6.0.62); published16:36:06 UTC; draft=false, prerelease=true |
| Публичные release assets | Все4 полных anonymous GET совпали по размеру/SHA256: APK272947606B, evidenceZIP47195339B, verification265798B, SHA256SUMS272B; всего320409015B |
| Feed | Commit5d24a50bed97434849f9a4a3d972bbafaec39bdf, soleparentb03a58ee9b5043a457cd1cd041e8fdda4fbcdf38; изменён только `channels/mouse/home-android.json`; остальные Git leaves сохранены |
| Publisher artifact | 15997258223;330196184B/SHA256e76e832369470e9dbe75d87d4c6dfcbfd02b9b48c5e5577e5c144d4d87f9de1f;394members/347803547B |
| Website artifact | 15998360915;182977B/SHA2562bd798c7a337e7725f3a05030450b999cc76a50e594c762dd78fac18edd46960;24members/739303B |
| Сайт | RU/EN карточки, downloads.json и downloads-current.js указывают Android6.0.62; HEAD200, полный GET200 и prefix/suffix Range206 проверены; редиректов нет |
| Независимый сайт→APK GET | Полные272947606B за22.143s, SHA2562e068bbe0835602e5c795eab071195880c708a0c46932edd374cba1f52b8669c; совпадает с подписанным APK и release asset |
| Другие загрузки | Mac6.0.61, Windows6.0.56, Linux6.0.42, AndroidTV1.0.1: записи каталога до/после совпадают по всем полям; их установщики заново не скачивались |
| Итоговый audit | 216057B, SHA256 `15cd278c354cac083f49582f4966ebbff43d61af8699e9816555357c7865aab5` |

Каталог сайта сначала содержал61; исходные четыре ожидания сохранены. Точный62 появился в пятой проверке16:41:04 UTC; независимый запрос также подтвердил его. Перезапуск публикации или административное вмешательство в сервер не потребовались.

Mac61 и его завершённая история сохранены в канонической сводке. Эта запись добавляет только документацию; Android product-код в main не сливался. Официальный GitHub release имеет пометку Pre-release: CI/API36 AVD подтвердили21 native группу, signed launch и фактический signed661→662 over-install, но физический телефон/TV, удалённое стриминг-воспроизведение и forcedDoze этим не подтверждены.
