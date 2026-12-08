# Минимальная следующая проверка owned CI Keychain

## Решение и граница

**До actual именованного stat-наблюдения — HOLD на изменение guard.** Если следующий original receipt покажет только смену inode при неизменных directory identity, device, type, UID, private mode и exact selected path, опубликованные исходники Apple поддерживают узкий кандидат: повторно аутентифицировать текущую базу исходным generated material в закрытой точке после64 и только затем связать admission с её текущим inode. Это условный дизайн для review, не реализация, не доказанная причина Source17 и не native PASS.

Кандидат способен разрешить replacement между созданием fixture и закрытым64. Он **не доказывает допустимость любого replacement во время работы65**. Существующие CJS/Swift проверки текущего admitted inode вокруг Allow должны остаться строгими. Если реальные данные затем обнаружат rotation внутри этого интервала, это отдельный отказ и отдельное основание для решения; заранее снять все проверки inode нельзя.

## Что действительно происходит в текущем коде

Reviewed checkout: `dfd8e58e6cab3a5a2dbafeae54e5e3201daf792c`. Хеши шести прочитанных файлов находятся в `receipt.json`; workflow, helper и source не изменялись.

| Точка | Текущая проверка и жизненный цикл |
|---|---|
| Создание | Python создаёт отдельный private directory, nonce path и generated material; отдельный Swift child создаёт и unlock-ит fixture, возвращает file dev/inode и завершается. |
| После64 | `replace_closed_predecessor` требует empty owned bundle до замены. `public_config()` затем проверяет selected default/search и сравнивает файл с creation dev/inode. |
| Запуск65 | CJS `validate()` повторяет file dev/inode после запуска конкретного child. Swift child повторяет `resourceCheck` перед поиском prompt, перед действием и после Allow. Он привязан к candidate PID/parent/UID/start/executable и исходному20s deadline. |
| Завершение | Consent child должен завершиться с original stdout/events; материал CJS очищается. Python хранит свою исходную private копию до выхода из scope. |
| Cleanup | Сначала нужны четыре исходных successful native lifecycle и empty owned bundle. Затем восстанавливаются прежние default/search с точным readback, `_owned_file()` разрешает удаление только scoped resource, после удаления снова проверяется selection. При ошибке lifecycle диагностический cleanup не разрешает удаление. |

Источник: `tools/mouse665-keychain-consent.py` (`_create`, `public_config`, `material_pipe`, `__exit__`); `tools/mouse665-keychain-consent.cjs` (`validate`, `begin`); `tools/mouse665-keychain-consent.swift` (`resourceCheck`, `create`, `consent`); `tools/mouse665-account-upgrade.py` (`native_exit_facts`, `isolated_signed_native`, `replace_closed_predecessor`); retained `tools/mouse-637-test-keychain.py` (`_restore`).

## Что позволяют утверждать первичные исходники

Все ссылки фиксируют Apple Security `db15acbe6a7f257a859ad9a3bb86097bfe0679d9`. Восемь ранее полученных файлов повторно сверены по Git blob SHA и SHA256. Это source analysis, не установленный бинарный Security.framework текущего runner.

- `AtomicFile::write` создаёт temp file; commit выполняет rename в исходный путь. Creation inode поэтому не обязан переживать обычную запись. Но этот механизм не устанавливает конкретный изменившийся Source17 predicate. [AtomicFile.cpp](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/OSX/libsecurity_filedb/lib/AtomicFile.cpp#L175-L188), [commit](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/OSX/libsecurity_filedb/lib/AtomicFile.cpp#L780-L819).
- Explicit-password Unlock вызывает парольный decode только в locked ветке. Already-unlocked valid non-login база может пройти без проверки переданного пароля. Fresh helper сам по себе это не исправляет: daemon common может быть общим для database identifier/signature/session. [makeUnlocked](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/securityd/src/kcdatabase.cpp#L1080-L1120), [common binding](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/securityd/src/kcdatabase.cpp#L320-L345).
- Lock инвалидирует keys и переводит common в locked state. Последующий locked explicit-password decode аутентифицирует зашифрованный DbBlob через выведенный ключ и HMAC. Это не утверждение о проверке всех bytes/records файла. Lock/Unlock — отдельные операции, не атомарная транзакция. [lockDb](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/securityd/src/kcdatabase.cpp#L2123-L2137), [decodeCore](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/securityd/src/dbcrypto.cpp#L302-L337).
- `SecKeychainCopySignature` копирует public `randomSignature`; getter не аутентифицирует её. Private/deprecated declaration и равенство этого поля не заменяют проверку material/current resource. Добавлять этот SPI или собственный crypto/parser только ради данного CI mismatch сейчас не обосновано. [getter](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/OSX/libsecurity_keychain/lib/SecKeychain.cpp#L1208-L1233), [declaration](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/OSX/libsecurity_keychain/lib/SecKeychainPriv.h#L104-L109).

## Условный минимальный checkpoint

1. Оставить nonce, exact private directory dev/inode, owner/mode/type, canonical path, selected default/search, single-use admission и private pipe. До работы с API подтвердить именно текущий обычный scoped file, без symlink/path escape. Открыть его без следования symlink, связать `fstat` с pathname и проверять ту же directory/current-file identity после операции. Любая смена во время checkpoint — отказ, без повторов. При использовании pathname API это защита наблюдаемого интервала; она не является недостижимой гарантией против злонамеренного same-UID swap-and-back между наблюдениями.
2. Выполнять checkpoint только после verified closed64/empty owned bundle, до65 и до исходного65 shell deadline. Использовать явный non-null `SecKeychainRef` для точного owned path. Lock → подтвердить locked status → Unlock с исходным generated material и `usePassword=true` → проверить success/unlocked status. Не считать одиночный Unlock authentication. Если до проверки состояние было locked, сохранение его исходной семантики нужно явно определить и проверить, а не молча менять стартовый сценарий65.
3. Только при успешной аутентификации и неизменном observed file на всём checkpoint разрешить новые **admitted** dev/inode. Сохранить исходный creation receipt неизменным; recorded transition должен отдельно связывать creation/current identity, время, closed64 boundary и результат owned authentication без material. Передача admitted identity должна быть согласована в Python, CJS, Swift и независимом reader; простая перезапись `_file_identity` не является доказательством.
4. Во время live65 оставить current admitted inode строгим во всех существующих CJS/Swift точках. Никакого Lock в live65 и никакой попытки получить разрешение повторно. Все прежние same-PID migration, original identity/session/vault и cold-network assertions продолжают определять результат.
5. Если позже отдельный late rotation мешает только cleanup, аналогичный checkpoint допустимо рассматривать после четырёх verified exits и exact selection restoration. До успешного подтверждения владения current file удаления нет. Прежние failure-exit guards, original selection и material lifetime сохраняются. Authentication не заменяет lifecycle proof.

## Требуемая модель и лишние обещания

Это случайная приватная временная CI-база. Требуется отказать при чужом пути/папке, symlink, неверном владельце/типе/mode, обычной посторонней базе с другим material, наблюдаемой подмене текущего файла и неподтверждённом cleanup. Generated material не идёт в argv/env/logs, login keychain/profile/ACL не входят в область действий. Эти требования совместимы с описанным **phase-limited** кандидатом при реальной quiescence.

Полная защита от злонамеренного процесса того же UID/root, читающего private memory или намеренно заменяющего файл между двумя API, не следует из текущей CI-модели или существующих guards. Её нельзя обещать, но и не нужно превращать в новый offline-crypto/rollback проект. Копия/rollback той же базы с тем же material не является тем же случаем, что unrelated foreign keychain; proposed checkpoint не доказывает freshness её содержимого. Сохранённые реальные migration assertions остаются обязательными и не заменяются ownership-checkpoint.

## Конкретно чего ещё нет

- Original Source18 row в фазе `signed65-admission`, где у directory все predicates true, у файла kind/notSymlink/UID/privateMode true, device совпал и отличается только inode. Если row отсутствует или отличается другое поле, этот кандидат не применим.
- Actual target-macOS проверка proposed Lock/status/explicit-Unlock на owned fixture: исходный material проходит, wrong material при подтверждённом locked state отказывает, foreign/symlink/path-change отказывают, исходный state и directory/current-file binding подтверждены. Сейчас такой код не написан и такой проверки нет.
- Original последующего65 прохождения, подтверждающий, что строгий live-consent interval и cleanup не встретили новую legitimate rotation. API source analysis не гарантирует этого результата.

**Практический итог:** небольшой controlled checkpoint поддержан источниками как условное направление для observed creation→closed64 inode-only mismatch. Универсальная безопасная замена всех inode guards текущими API/доказательствами не установлена. Никаких изменений или native actions в этом review не выполнено.
