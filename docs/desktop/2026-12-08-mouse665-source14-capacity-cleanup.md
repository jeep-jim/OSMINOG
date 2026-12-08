# Mouse65 Source14 — закрытие временных стартовых вкладок

## Наблюдаемый отказ

Exact Source14 `0852c806a29cb039fbd018058efd0ae15647c0e5`, tree
`af6a91eeea99951edf3a66254c0ba26efcc814a0`,
[run48002259008/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48002259008),
native job147263147818: installed UI **FAILURE**. До Glass выполнение не дошло.
Ранний artifact16142318706 полностью скачан:3,475,587B,
SHA256 `69a7441396fba32738efdafb37312759cdec8e6a5094991f6bed57fbd4a671c8`;
все38 ZIP members прошли CRC. [Архив и хеши members](evidence/mouse665-source14-capacity-cleanup/archive-verification.json).

В `installed-write.json` сохранены все16 переходов нового room-capacity сценария.
Их размещение независимо перечитано exact Source14 reader; исходные три
WebContents, timeOrigin и хеши черновиков совпадают до/после и в каждом переходе.
Однако финальное сравнение `proof.after` с `proof.original` отказало:
логических вкладок23 вместо3, «За комнатой»21 вместо1. В `browser.tabs`
по-прежнему ровно три исходных native страницы. [Точные наблюдения и результаты](evidence/mouse665-source14-capacity-cleanup/review.json).

## Причина и исправление

`desktop/mouse-start.cjs` хранит `mouse://start` в отдельном внутреннем Map.
Они входят в `browser.state().tabs`, но не создают native WebContents и потому
отсутствуют в `browser.tabs`. Cleanup нового native fixture использовал
`if(browser.tabs.has(id))` и пропускал эти вкладки. Осталось ровно20:
пять подготовительных вкладок +16 обычных открытий −одна явно закрытая
двенадцатая вкладка. Это объясняет оба фактических счётчика без предположения
о задержке renderer или об удалении исходных страниц.

Исправлен только cleanup проверочного сценария. Он читает полный логический
список, проверяет прежние комнату/epoch и сохранность исходных ID, затем закрывает
созданные им вкладки через прежний `MouseTest.mutateDesktopTabs('close-tab', ...)`.
После каждого закрытия проверяет фактическое исчезновение ID из логического
состояния. Ранее закрытая вкладка допускается; исходный ID, чужая комната или
другой профиль отклоняются до закрытия.

Все16 переходов, реальные CGEvent inputs, снимки1/12/13, проверки membership,
сохранения раскладки и точное финальное равенство исходному состоянию сохранены.
В этой первой правке production код, живые страницы и independent reader не изменены.

## Проверка и границы результата

- **15 Node tests PASS**: тест исполняет настоящий internal owner из
  `mouse-start.cjs` с fixtures только для Electron/IPC/storage. Воссоздаёт20
  внутренних вкладок при трёх native страницах, закрывает все20 и проверяет
  пустой сохранённый `quadroStartTabs` и прежние native object identities.
- Отдельная подстановка прежнего native-only guard в этот тест даёт ожидаемый
  **FAILURE:0 закрытий вместо20**. После неё исправленный файл восстановлен
  побайтно. [Отрицательная проверка](evidence/mouse665-source14-capacity-cleanup/capacity-cleanup-old-guard.log).
- Проверки отказа закрывают путь для исходных ID, смены комнаты/epoch и
  подтверждения закрытия без фактического удаления логической вкладки.
- **9 Python reader tests PASS**. Неизменённый reader продолжает отклонять
  исходный Source14 proof, где `passed=false`; сохранённые16 переходов не
  превращаются в общую native приёмку.

[Node log](evidence/mouse665-source14-capacity-cleanup/capacity-cleanup-node.log) ·
[Python log](evidence/mouse665-source14-capacity-cleanup/capacity-reader-python.log).
Исправленный cleanup требует нового установленного запуска. Source14 остаётся
FAILURE; его write/read, Glass и Nora не объявляются прошедшими.

## Дополнение: точное наблюдение закрытия двенадцатой вкладки

Отдельный followup `8c2590c1` заменяет native-only predicate ожидания после
закрытия двенадцатой вкладки на `browser.state().tabs`: наблюдение теперь само
проверяет owner внутренних стартовых вкладок.15 Node tests PASS.

Независимый reader дополнительно связывает `growth-13.after` с
`empty-twelfth.before`: исчезнуть должен только ID из `growth-12`, опустеть
должен только его slot; все прочие поля сохраняются. Предыдущий reader принимал
две согласованные синтетические подмены: закрытие другой размещённой вкладки и
простое освобождение slot без логического закрытия. Новый reader отклоняет обе;
**10 Python tests PASS**. Все эти проверки обозначены синтетическими.

Фактические raw Source14 rows уже соответствуют строгому переходу, но весь
неуспешный proof по-прежнему отклоняется. [Отдельная проверка до/после](evidence/mouse665-source14-capacity-cleanup/twelfth-close-review.json),
[Python log](evidence/mouse665-source14-capacity-cleanup/capacity-twelfth-reader-python.log),
[Node log](evidence/mouse665-source14-capacity-cleanup/capacity-close-witness-node.log).
Production поведение и pixel/native input требования не изменяются.
