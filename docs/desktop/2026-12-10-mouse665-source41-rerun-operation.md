# Source41: подготовленный однократный полный повтор

Состояние на момент подготовки: **не активирован**. Два файла подготовлены отдельно от действующих source/publisher checkout. Source41 `62e599fe693bef070a350a2b5b17ef22aa6c53b5`, run `48381804371/1`, native job `148589512922` ещё не объявлены неуспешными этой подготовкой. По последнему оригинальному опросу агента в 19:22:49 UTC 09.12.2026 run и native job были QUEUED, без шагов. Если Source41 получит runner, успешно завершится или выдаст другую ошибку, эту операцию не активировать.

## Назначение и изоляция

Единственная предполагаемая ветка: `mouse/operations65-rerun-source41` в `jeep-jim/OSMINOG`. Единственный trigger — push изменения `.github/workflows/mouse-operations65-rerun-source41.yml` на эту ветку. Операция выполняется на Ubuntu; source SHA/ref и исходный workflow Mac не меняются. Checkout, новые credentials, release/feed/site/publisher действия и загрузка артефактов отсутствуют. Используется стандартный краткоживущий `${{ github.token }}` текущего задания с `contents: read`, `actions: write`, `checks: read`; остальные permissions не выдаются.

После независимого review root может активировать ровно эти два файла **только при реально подтверждённом повторном отказе выделения runner**. Код дополнительно проверяет свежие ответы GitHub:

1. Текущая source-ветка указывает ровно на Source41; run принадлежит этому repo, SHA, branch, push event и `mouse-macos-ui65.yml`, является завершённой FAILURE-попыткой1. Workflow включён.
2. В попытке ровно три задания с исходными именами. Public и renderer завершились SUCCESS. Точный native job завершился CANCELLED, `runner_id=0`, `steps=[]`.
3. `check_run_url` получен из этого native job и ограничен HTTPS API этого repo. Проверяются SHA, check suite, имя, состояние и реальные annotations; обязательна исходная ошибка о невозможности выделить hosted runner после нескольких попыток.
4. Непосредственно перед единственным POST повторно читаются source ref и run. Любое другое наблюдённое состояние прекращает операцию.

Единственная мутация: `POST https://api.github.com/repos/jeep-jim/OSMINOG/actions/runs/48381804371/rerun`, без debug logging. Нет partial-rerun, cancel, enable-workflow, автоматического повторения HTTP или переходов по redirect. Собственные попытки оператора после первой отвергаются; concurrency сериализует его push-запуски. REST не предоставляет атомарный compare-and-swap для rerun: между последними GET и POST остаётся обычное окно конкурентного изменения. API-ошибка или неоднозначный транспортный результат требуют чтения фактического состояния; повторный POST автоматически не выполняется.

В журнал записываются исходные ограниченные JSON bodies ответов, status, URL, время, размер, SHA256 и GitHub request ID. Authorization не выводится. HTTP201 означает принятие запроса полного повторения, а не получение runner, успешную новую попытку или release readiness. Новую попытку root наблюдает отдельно; для нового pin нужны все три успешных задания и полные оригинальные архивы одной фактической попытки. Исходный неуспешный результат остаётся сохранённым.

## Официальный контракт GitHub

GitHub документирует `/rerun` для GitHub App installation access token с repository permission `Actions: write`; стандартный `GITHUB_TOKEN` является таким токеном, ограниченным репозиторием workflow. Это документированное основание использования токена; фактическая доступность endpoint для этой операции ещё не проверялась вызовом POST. Политика GitHub/repository и доступность runner могут привести к отказу.

- [REST: Re-run a workflow](https://docs.github.com/en/rest/actions/workflow-runs#re-run-a-workflow).
- [GITHUB_TOKEN: тип токена и область действия](https://docs.github.com/en/actions/concepts/security/github_token).
- [Re-running workflows and jobs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs): прежние `GITHUB_SHA`, `GITHUB_REF` и privileges первоначального actor; предел 30 дней и 50 повторений; отключённый workflow повторить нельзя.
- [REST: List check run annotations](https://docs.github.com/en/rest/checks/runs#list-check-run-annotations): чтение annotations требует `Checks: read`.

Ограничение событий, создаваемых `GITHUB_TOKEN`, не используется для запуска source через новый push. Здесь вызывается документированный endpoint полного повторения существующего run. Никакой успешный результат выполнения или публикации из этой подготовки не следует.

При подготовке проверены разбор YAML и синтаксис inline Python. В семи локальных synthetic controls сетевой API заменён контролируемыми ответами: допустимое состояние приводит к одному вызову mock POST; queued run, полученный runner, выполненный native step, другая annotation, сменившийся source SHA и повторная target attempt — к нулю. Реальных HTTP-вызовов из оператора не было. Это проверка служебного кода, не новая source/release gate.
