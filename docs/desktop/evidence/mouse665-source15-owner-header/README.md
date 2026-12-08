# Mouse65 Source15: последний край полосы вкладок

Источник: [Source15 run48010608593/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48010608593), exact SHA `2c7708b3149533c07d11645795cb6e005ec77911`. **Owner WRITE и весь owner gate завершились отказом. A/B/A workspace restore не запускалось.**

## Оригинальный архив

[Artifact16145833481](https://github.com/jeep-jim/OSMINOG/actions/runs/48010608593/artifacts/16145833481), 518862B, SHA256 `b7b11d6d66cdfab74038667761da4c006434f235b217d62031ccb5476a629640`. Полный исходный ZIP сохранён один раз: `/tmp/mouse65-source15-owner-failure/artifact.zip`. Все 35 ordinary members проверены по размеру, CRC и SHA256; дубликатов, ссылок, шифрования или небезопасных путей нет. Metadata сверена с exact source/run/attempt.

В этой папке сохранены исходные `mouse665-fullscreen.json`, `owner-write-failure.json`, metadata и полный member manifest. SHA256 raw fullscreen receipt: `053e17969cf916ef7b62f00923afda266c3934d27ec328aea5cf9a8754703ba7`. `tools/fixtures/mouse665-header-source15.json` содержит точно его последний header readback; регрессии проверяют связь с неизменённым оригиналом.

## Точная последняя фаза

Установленный process PID33820, native NSWindow255. `assertHeader()` остановил проверку после открытия сотой вкладки, до её screenshot и до создания101-й вкладки. Сообщение: `The active or new tab is already visible without a fixture scroll`.

| Наблюдение | Значение CSS px |
| --- | ---: |
| Левая граница полосы | 207.390625 |
| Ширина полосы | 695.609375 |
| Правая граница полосы | 903 |
| Левая граница последней активной вкладки | 875.859375 |
| Ширина активной вкладки | 28 |
| Правая граница активной вкладки | 903.859375 |
| `scrollWidth` / `clientWidth` | 2922 / 696 |
| Фактический `scrollLeft` | 2226 |

Правый край выступает на `903.859375 −903 =0.859375`, хотя прокрутка уже достигла `2922 −696 =2226`. Независимый Python reader отвергает этот же original header; допуск reader не изменён.

## Предыдущие исправления подтвердились частично

`independent-original-review.json` фиксирует независимый повторный разбор exact Source15 readers:

- Четыре fullscreen OS кадра проверены по целым original display/crop PNG, установленному PID/window, native clip observations и закреплённым цветам страниц. Фактический root radius0.
- Обе Escape пары проверены по исходным CGEvent/AppKit deliveries и owning WebContents; четыре прежних документа и native geometry сохранены.
- Обе13-tab темы проверены по actual root radius12, circular curve, identity transforms, неизменным observations и исходным PNG: **38486 полностью видимых pixels, 0 несовпадений, 46 частично обрезанных corner footprints**. Каждая тема принята с первого acquisition.
- `clipFailure` отсутствует. Все captures принадлежат PID33820/window255.

Это **шесть частично проверенных кадров и два Escape**, а не полная приёмка owner/fullscreen. Исходный Source15 сохраняет FAIL.

## Узкое product исправление

Single-window header получает настоящий `padding-inline-end` в1 CSS px. Этот отступ входит в расчёт `tabstripFit`; обычная сетка и пустая полоса сохраняют нулевой отступ. Автоматический reveal округляет запрошенную позицию наружу: `ceil` для скрытого правого края, `floor` для левого. Уже видимый tab и ручная позиция не меняются без нового fit signature.

Для сохранённых координат Source15 content end равен `903.859375 +2226 −207.390625 =2922.46875`. Один дополнительный CSS px даёт расчётный extent2923 и допустимую целевую позицию2227. В модели этого исходного кадра последний край перемещается на902.859375, внутрь полосы. Это расчёт по исходным данным; фактическое новое отображение ещё должен подтвердить Chromium/native CI.

Основание выбора геометрии: [CSSOM View, Element scrolling members](https://drafts.csswg.org/cssom-view/#element-scrolling-members) определяет `scrollWidth` и `clientWidth` как целочисленные значения; [CSS Overflow3, scrollable overflow calculation](https://drafts.csswg.org/css-overflow-3/#scrollable-overflow) учитывает завершающий padding в scrollable area. Это текущие редакторские drafts, использованные для проверки смысла API; установленные оригиналы выше являются источником конкретного отказа.

**Native helper, pixel matcher, fullscreen/header/sidebar readers, существующие допуски и A/B/A restore guards не менялись.**

## Проверки и следующий gate

18 targeted Node tests PASS: existing tab-order/fitting/chrome contracts и новый regression на исходных дробных координатах. Original `assertHeader()` по-прежнему отвергает Source15. Три Python header/sidebar contracts PASS, включая независимый отказ на том же оригинале. Syntax и source closure проверены.

Обязательный shipped-shell renderer gate дополнен размерами1000/1015/1016/1017/1024/1440 для100 и101 вкладки. Он использует обычный resize и проверяет видимость активной вкладки, наличие реального end padding и сохранность прежней room/drag/close последовательности; fixture scroll для этих новых случаев отсутствует.

Локальная попытка Chromium остановилась до открытия страницы: `/usr/bin/chromium` является launcher, его бинарный `/usr/lib/chromium/chromium` отсутствует. Дополнительный браузер не скачивался; sandbox не отключался. **Новые renderer cases и установленное отображение остаются pending до Source16 CI.**
