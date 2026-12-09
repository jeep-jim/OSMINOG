# Mouse65 Source14 — два завершённых capture-сценария Норы

Это **частичная проверка из неуспешного native notebook запуска**, не общая
приёмка capture, Glass, source или release. Source14
`0852c806a29cb039fbd018058efd0ae15647c0e5`,
[run48002259008/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48002259008),
PID28698. [Полные измерения, PNG identities и границы](evidence/mouse665-source14-nora-partial-review.json).

Artifact16141988027 `mouse65-macos-notebook-failure-diagnostics-1`:21,016,122B,
SHA256 `1e6eccc4411bd09ae0e7fcb9af0bbcf564e688ad2b715b25f650657a0e8d2c9c`.
Ранее скачанные bytes повторно хешированы; CRC всех118 members проверен.
Два Nora rows перечитаны неизменёнными pixel/geometry функциями exact Source14
`tools/mouse665-capture-preservation-evidence.py`.

| Вход | Подтверждённый результат |
|---|---|
| Нижняя кнопка | Реальный CGEvent/trusted pointerdown пришёл в `HTML`. Строгий root-retarget witness подтверждает единственный видимый modal `#desktop-tray`, открытую Нору и кнопку вне её bounds. В исходном shell и frozen изображении совпали все268,552 непрозрачных пикселя панели, mismatched0. |
| Сочетание клавиш | Одна реальная capture request и одна acquisition через `desktopCapturer`. Декодированные bytes первого OS frame1024×768 точно совпали с editor frozen bitmap. В шести пригодных glyph regions559 ink pixels, missing0 при прежнем tolerance2/minimumInk16. |

В обоих случаях `before`, состояния до/после acquisition и `restored` совпали;
сохранены три уникальных native WebContents и исходная рабочая область. Реальный
CGEvent Escape завершил редактор; после него обычное закрытие панели сработало.
Оба итоговых изображения просмотрены: открытая Нора присутствует.

Полный native proof содержит только10 завершённых rows и `passed=false`.
Следующий `hints/button` завершился отказом в `acquiring-source`: подсказки
скрылись до первого получения кадра. Полный unchanged reader закономерно
отклоняет такой proof (`installed Mac65 proof required`); native menu gate
здесь не достигнут. Измерения двух Nora rows не заменяют повторный полный запуск.

Отдельный UI/Glass driver остановился раньше fade-проверок из-за cleanup
room-capacity fixture; [причина и узкое исправление](2026-12-08-mouse665-source14-capacity-cleanup.md)
сохранены отдельно. Glass tab pixels Source14 не объявляются проверенными.
