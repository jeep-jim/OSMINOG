# Mouse Store · Developer · PR 252

Base 5d4206a60094d23d85a4fe6f89217e9e88c2285f. First change 4af7914ae2975e1ac728f8991c8f80591f1eaff0. Website validation 52714381865. Local Node 24 HTTP suite 7/7 including grant denial and idempotency. Chromium mocked checkout only. Desktop needs release. Owner grants are distinct from invoices, one year, no stacking on active access. Payment confirmations still credit a paid year.

## Доступ и HTTPS для Mouse

Обычная публикация Mouse работает через osminog в /opt/osminog. Для проверки сервера в GitHub откройте jeep-jim/AvtoCena → Actions → regcloud-staging-inspect.yml → Run workflow → main. [Проверка](https://github.com/jeep-jim/AvtoCena/actions/runs/52726200151) только читает состояние. Закрытый клиентский ключ остаётся в секрете REGCLOUD_SSH_KEY окружения regcloud-staging. Публичный ключ хоста ED25519 используется для сверки сервера. Сохраняйте строгую проверку known_hosts.

Для изменений Nginx требуется отдельное согласование и разовое задание. [Выполненная правка](https://github.com/jeep-jim/AvtoCena/actions/runs/52726705531) от 30.12.2026 затронула только /etc/nginx/conf.d/mouse.black.conf. Временное задание удалено из main. Не перезапускайте старое задание.

1. Сверить текущую конфигурацию и контрольные ответы главной Mouse, API и Автоцены. Сделать свежую копию файла в каталоге с доступом только root. Копия до этой правки сохранена в /root/mouse-csp252-r8hg_bpw/mouse.black.conf.
2. В единственном заголовке CSP только для /developer.html разрешены запросы к /v1/accounts/developer/available и /v1/accounts/developer/web на https://mouse.black и фреймы https://lava.top и https://*.lava.top. На остальных страницах сохранён прежний режим.
3. Проверить nginx -t, выполнить плавный reload и повторить контрольные запросы. При регрессии восстановить свежую копию, проверить конфигурацию и повторить reload. Не перезапускать сервер.
4. Проверить RU и EN, enabled=true и ответ 400 INVALID_REQUEST на пустой JSON заказа. Для выдачи доступа нужен счёт, связанный с Mouse ID. Публичная ссылка товара для этого не подходит. Реальную оплату, переходы банка и webhook проверять отдельно.
