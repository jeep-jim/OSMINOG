# Mouse65 Mac Source43 — начало нативной подготовки Норы

Основа: Source42 `82e2abb5e2b64d9bc829f401987898fc243c47e4`.
[Run48411506250/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48411506250) завершился FAILURE; owner step18 остановился на первом движущемся кадре Норы:174.4ms при прежнем лимите150ms. Исходный owner ZIP artifact16339888320:1873777B, SHA256 `64aa70a9d98e3026a52075ec5121be41ed90dcab064e91eecb7c32ac2d42cd39`. Исходный failure не заменён последующей диагностикой.

Точная временная шкала: доверенный click→motion.request98.0ms, autoplay108.2ms, pending109.6ms, ready-resolved174.1ms, первый измеренный движущийся кадр174.4ms. RAF timestamp сам по себе не доказывает, что нативные пиксели появились раньше. Полные original log/JSON и идентичности закреплены в диагностическом receipt blob `3d74091314a14a6cde959787f7cc81616e93b80c` OSMINOG.

В прежнем порядке вызов showLive ещё ожидал prepare/publish, пока Нора синхронно строила карточки; запрос preservePages начинался позже. Теперь optional synchronous prepareContent вызывается после начала preservePages Promise, перед ожиданием его ACK. Нора готовит прежние закрытые, clipped/inert карточки в этом callback. После ACK остаются showModal, свежий render и motion.open.

Сохранены native ownership, поколения/отмена, живые страницы, окончательная геометрия, browser-owned autoplay300ms и gate150ms. Нет нового capture, ожидания, изменения часов или допуска. Другие модальные окна не используют callback.

В существующих mouse-burrow.test.cjs и mouse-overlay-metadata.test.cjs добавлена проверка совместного исполнения настоящих open/show: native request предшествует карточкам; ACK и свежие данные обязательны; cancel/detach/rejection/card throw, поздний ACK/rejection и обычные overlays не оставляют владельца или анимацию. V8 syntax проверен; Node/native после этих изменений ещё не исполнены в текущей недоступной локальной среде. Команда существующих focused tests: `cd desktop && node --test mouse-burrow.test.cjs mouse-overlay-metadata.test.cjs`.

Изменение устраняет доказанный порядок лишней сериализации. Измеренное ускорение и полная приёмка Source43 до нового actual CI не заявлены.
