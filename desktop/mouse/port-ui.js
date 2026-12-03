'use strict';

(function (root) {
  const COPY = {
    ru: {
      inputPermissionDenied: 'Android отклонил управление. Если на телефоне есть «Отладка по USB (настройки безопасности)», включите её. Затем перезагрузите телефон и подключитесь снова.',
      connectControl: 'Настроить управление', directRoute: 'Прямое управление Android', companionRoute: 'Mouse', directSetupHint: 'Для мыши, клавиатуры и погашенного дисплея выберите телефон ниже. Подойдёт USB или беспроводная отладка. Разрешение записи экрана macOS для этого не нужно.', companionRouteHint: 'Экран и управление разрешаются в «Mouse» на телефоне.', companionLockedHelp: 'Включите и разблокируйте телефон. Затем продолжите показ в «Mouse». При блокировке Android приостанавливает показ и управление.', companionAccessHelp: 'В «Mouse» на телефоне нажмите «Настроить управление». Приложение поможет включить службу в специальных возможностях Android.', companionConsentHelp: 'В «Mouse» на телефоне разрешите управление для этого подключения.', companionWaitingHelp: 'Ждём готовности управления на телефоне.', companionLocalOff: 'Управление выключено в Mouse. Включите его для этого соединения.', resumeCompanion: 'Продолжить показ', nextConnection: 'При следующем подключении',
      openPhone: 'Открыть телефон', openAgain: 'Попробовать снова', readyPhone: 'Телефон найден — можно открывать.', noCable: 'Подключить без кабеля', noCableHint: 'Android 11 и новее · одна сеть Wi-Fi', phoneSettings: 'Настройки изображения и управления', inputOnSummary: 'Мышь и клавиатура включены.', inputOffSummary: 'Управление выключено.', displayOffSummary: 'Экран телефона погаснет.', displayOnSummary: 'Экран телефона останется включённым.', usbHelp: 'Как разрешить подключение по USB', usbHelpText: 'Подключите телефон кабелем. В настройках телефона включите «Для разработчиков» → «Отладка по USB». Разблокируйте телефон и нажмите «Разрешить» в запросе отладки.', developerHelp: 'Где найти «Для разработчиков»', developerHelpText: 'Откройте настройки телефона → «О телефоне» → «Номер сборки» и нажмите на номер 7 раз. Затем вернитесь в настройки и найдите «Для разработчиков». Названия разделов зависят от телефона.', wirelessGuide: 'Подключение без кабеля', wirelessStep1: 'Подключите Mac и телефон к одной сети Wi-Fi.', wirelessStep2: 'На телефоне: «Для разработчиков» → «Беспроводная отладка». Включите её.', wirelessStep3: 'Выберите «Подключить устройство с помощью QR-кода» и отсканируйте код ниже.', wirelessCameraHint: 'Этот код сканируется из настроек беспроводной отладки телефона.', companionAlternative: 'Приложение Port · только с включённым экраном', cancelConnect: 'Отменить', connectFailed: 'Не удалось открыть телефон', retryHint: 'Проверьте подсказку и нажмите «Попробовать снова» в карточке телефона.', stagePreparing: 'Готовим подключение в Mouse…', stageDevice: 'Проверяем разрешение телефона…', stagePush: 'Готовим передачу экрана на телефоне…', stageForward: 'Открываем соединение с телефоном…', stageServer: 'Запускаем передачу экрана…', stageVideo: 'Ждём видеопоток телефона…', stageControl: 'Подключаем мышь и клавиатуру…', stageFirstFrame: 'Показываем первый кадр…', startupTimeout: 'Телефон не передал изображение вовремя. Разблокируйте его, проверьте разрешение отладки и попробуйте снова.', connectionInterrupted: 'Подключение прервалось. Проверьте телефон и попробуйте снова.', deviceNotFound: 'Подключите телефон по USB или выберите способ без кабеля.', currentConnection: 'Подключение телефона',
      title: 'Подключить телефон', subtitle: 'Чтобы подключить телефон, скачай «Mouse».', close: 'Закрыть меню Port',
      homeName: 'Mouse', homeTagline: 'Твой телефон в пространстве Mouse', homeNetwork: 'Телефон и Mac должны быть в одной сети Wi-Fi.', homePermissions: 'Экран и управление', homeViewOnly: 'Экран виден · управление ещё не включено', homeEnable: 'Включить управление в Mouse', homeInstallHint: 'Нажми «Подключить телефон» — появится QR для установки и подключения приложения.', homeScreenHint: 'Во время работы экран телефона должен оставаться включённым и разблокированным.', homeReady: 'Можно управлять мышью и клавиатурой.',
      android: 'Android', iphone: 'iPhone', pairingTitle: 'Подключение Android через отладку', pairingHint: 'Android 11 и новее: для сопряжения включите «Беспроводную отладку» в настройках разработчика.',
      pairingStart: 'QR для беспроводной отладки', pairingStop: 'Скрыть QR', pairingUnavailable: 'QR-сопряжение недоступно', pairingUnavailableHint: 'Для этого способа нужен ADB на Mac. Окно уже подключённого телефона можно выбрать ниже.',
      pairingScan: 'На телефоне выберите «Подключить устройство с помощью QR-кода».', pairingOnly: 'После сканирования телефон появится выше. Нажмите «Открыть телефон».',
      pairingExpired: 'Код истёк. Создайте новый, когда будете готовы.', pairingWorking: 'Подготавливаем сопряжение…', pairingPaired: 'Телефон разрешил подключение. Нажмите «Открыть телефон» в списке выше.', qrUnavailable: 'Не удалось показать QR. Остановите сопряжение и повторите попытку.',
      methodAndroid: 'Первое подключение: соедините телефон и Mac кабелем USB, включите отладку по USB в настройках разработчика и подтвердите этот Mac на телефоне. Затем выберите «Подключить по Wi-Fi» — Mouse запомнит телефон.',
      directTitle: 'Телефон внутри Mouse', directHint: 'Управляйте приложениями мышью и клавиатурой. Физический дисплей телефона можно погасить.', usb: 'USB', wireless: 'Wi-Fi', wirelessSetup: 'Подключить по Wi-Fi без кабеля', wirelessHint: 'После подтверждения подключения кабель можно убрать. Mac и телефон должны быть в одной сети.', savedDevices: 'Ваши телефоны', savedConnect: 'Подключить без кабеля', forget: 'Забыть телефон', finding: 'Ищем телефон…', wirelessWorking: 'Подключаем по Wi-Fi…', wirelessReady: 'Wi-Fi подключён. Кабель можно отключить.', savedHint: 'Если телефон перезагружен или сеть изменилась, может понадобиться снова подключить USB либо включить беспроводную отладку.', screenOff: 'Гасить дисплей телефона', screenOffHint: 'Изображение и управление остаются в Mouse. Защитная блокировка телефона — отдельная функция.', screenOn: 'Включить дисплей телефона', typingHint: 'Для текста на любых языках Mouse использует вставку через буфер телефона. Буфер Mac автоматически не читается.', directStepUSB: 'Подключите USB', directStepUSBHint: 'Один раз включите отладку по USB', directStepAllow: 'Разрешите подключение', directStepAllowHint: 'Подтвердите этот Mac на телефоне', directStepConnect: 'Откройте телефон', directStepConnectHint: 'Выберите Wi-Fi или продолжите по USB', pastePhone: 'Вставить текст на телефоне', pasteNeedsConsent: 'Разрешите обмен буфером в настройках Порта, чтобы вставить текст с Mac.',
      methodIphone: 'Для беспроводного подключения откройте системный «Видеоповтор iPhone». Он работает в отдельном окне Apple. Прямое подключение iPhone в Mouse по QR пока недоступно.', iphoneOpen: 'Открыть «Видеоповтор iPhone»', iphoneHint: 'Подключение и управление выполняются в приложении Apple. Для показа окна QuickTime используйте отдельный способ ниже.',
      sources: 'Показать окно Mac', refresh: 'Обновить список', select: 'Показать в сетке', empty: 'Откройте окно с экраном телефона и обновите список.', permission: 'Разрешите Mouse запись экрана в системных настройках macOS, затем повторите выбор окна.',
      example: 'Пример размещения', previewTitle: 'Телефон — одно из окон', previewText: 'Переносите панель по сетке. Меняйте размер. Сворачивайте в нижний трей без отключения.', tabs: 'Ваши вкладки', previewPhone: 'Телефон',
      viewOnly: 'Только просмотр', noAudio: 'Без звука', receiverOnly: 'Android можно подключить напрямую с управлением. Выбранное окно Mac и iPhone доступны в режиме просмотра.',
      privacy: 'Захватывается только выбранное окно Mac.', notifications: 'Звонки и уведомления', notificationsLater: 'Пока недоступны. Включение будет только по вашему выбору.',
      sessions: 'Экраны Port', live: 'Трансляция', connecting: 'Ожидание видео…', stopped: 'Трансляция остановлена', show: 'В сетку', disconnect: 'Отключить', hide: 'В трей', hideHint: 'Свернуть в нижний трей без отключения',
      back: 'Назад', home: 'Главный экран', recent: 'Открытые приложения', lock: 'Выключить экран', inputUnavailable: 'Для этого источника управление недоступно.',
      latency: 'Задержка: —', latencyHint: 'Сквозная задержка телефона не измеряется этим оконным адаптером.', fps: 'кадр/с', fpsHint: 'Измеренная частота отображения; последнее доступное измерение.',
      initial: '', starting: 'Открываем экран телефона…', connected: 'Экран подключён. Его можно перемещать и сворачивать без отключения.',
      blocked: 'Port недоступен в инкогнито или при блокировке.', unavailable: 'Port доступен только на поддерживаемом Mac.', captureMissing: 'Захват окна недоступен в этом окружении.',
      lanTitle: 'Mouse для Android', lanStart: 'Подключить телефон', lanStop: 'Отменить подключение', lanHint: 'Открой QR обычной камерой телефона. Установи «Mouse» и вернись на страницу подключения.', lanSteps: 'Приложение уже установлено? Открой QR и нажми «Открыть Mouse».', lanLimit: 'Управление потребует разрешения на телефоне. Приложение проведёт по настройке.', lanUnavailable: 'Подключение через приложение сейчас недоступно.', lanWorking: 'Готовим подключение…', lanExpired: 'QR устарел. Покажите новый код.', lanApprove: 'Коды совпадают', lanCancel: 'Отменить подключение', lanVerify: 'Сравните код в Mouse и «Mouse»', lanPhone: 'Подтвердите код и показ экрана на телефоне', lanWaiting: 'Ждём подключения телефона',
      controlMenu: 'Действия с телефоном', phoneInput: 'Ввод на телефоне', inputHint: 'Нажмите на экран телефона, затем печатайте. Колесо прокручивает, перетаскивание выполняет жест.', inputGrant: 'Включите управление в «Mouse» на телефоне.', inputBusy: 'Телефон ещё выполняет действие. Подождите немного.', inputTooLong: 'За одно действие можно передать до 4096 байт текста.', resume: 'Продолжить трансляцию', resumeHint: 'Продолжить подключение без нового QR', unlockPhone: 'Разблокируйте телефон, чтобы продолжить.', pausedPhone: 'Показ экрана приостановлен.', permissionPhoneScreen: 'Разрешите показ экрана в «Mouse» на телефоне.', screenLatencyUnknown: 'Задержка экрана не измерена', progressQR: 'Скачай «Mouse»', progressQRHint: 'Открой QR камерой телефона', progressCode: 'Подключи к Mouse', progressCodeHint: 'Подтверди одинаковый код', progressScreen: 'Разреши экран и управление', progressScreenHint: 'Подсказки появятся в приложении', connectionReady: 'Телефон подключён',
      retry: 'Подключить заново', reconnectHint: 'Открыть меню подключения телефона', tools: 'Настройки', toolsHint: 'Управление, буфер, файлы и разрешения телефона', advanced: 'Другие способы подключения', windowMethod: 'Захват окна Mac / QuickTime', windowHint: 'Разрешение записи экрана нужно только для этого способа. Подключение Android напрямую его не использует.', captureRestart: 'macOS не вернула список окон. Если доступ уже включён, полностью закройте и снова откройте Mouse, затем обновите список. Подключение Android доступно отдельно.',
      sourceEnded: 'Источник прекратил трансляцию.', source: 'Окно Mac', port: 'Port — телефон в сетке', connectedCount: 'подключено',
      devices: 'Подключённые Android', refreshDevices: 'Найти телефон', noDevices: 'Телефон пока не обнаружен. Подключите USB или выполните Wi-Fi-сопряжение.', unauthorized: 'Подтвердите отладку на телефоне', offline: 'Не подключён', directConnect: 'Готов к подключению', quality: 'Качество', economy: 'Экономно · 30 кадр/с', balanced: 'Баланс · до 60 кадр/с', detail: 'Детально · до 60 кадр/с', allowInput: 'Разрешить управление', interactive: 'Управление включено', screenSleepHint: 'Выключает экран Android; блокировка паролем зависит от настроек телефона.', sidebar: 'В боковую панель', sidebarHint: 'Переместить вправо без отключения', sessionOptions: 'В этом подключении', allowClipboard: 'Разрешить обмен буфером', toPhone: 'Буфер → телефон', fromPhone: 'Буфер ← телефон', insertText: 'Вставить текст', textPlaceholder: 'Текст для телефона', textHint: 'Вставка меняет буфер телефона и требует разрешения обмена.', linkPlaceholder: 'https://…', sendLink: 'Открыть на телефоне', selectionAI: 'Выделенный текст → ИИ-сайт', copied: 'Буфер передан.', directMissing: 'Прямое подключение Android недоступно в этом окружении.',
      companionTitle: 'Файлы и события телефона', companionHint: 'Компаньон Port нужен для прямого канала данных, звонков и уведомлений. Сначала сравните код на двух экранах; разрешения включаются отдельно на телефоне.', companionInstall: 'Установить и открыть Port', companionOpen: 'Открыть компаньон', companionStop: 'Отключить компаньон', companionReady: 'Компаньон подтверждён', companionWaiting: 'Подтвердите совпадение на телефоне', companionVerify: 'Сравните код на обоих экранах', companionMatch: 'Коды совпадают', companionMismatch: 'Не совпадают', companionWork: 'Подключаем компаньон…', notifyConsent: 'Запросить уведомления', callsConsent: 'Запросить звонки', permissionPhone: 'Доставка начнётся после отдельного разрешения на телефоне.', alertsEmpty: 'Новых событий телефона нет.', ringing: 'Входящий звонок', offhook: 'Звонок активен', idleCall: 'Звонок завершён', dataTitle: 'Прямой канал данных', dataConnected: 'DataChannel подключён', dataConnecting: 'Соединяем устройства…', dataMissing: 'Для файлов подключите компаньон и прямой сетевой маршрут.', dataRetry: 'Повторить соединение', dataRtt: 'RTT данных', chooseFiles: 'Отправить файлы', chooseFolder: 'Отправить папку', dropHint: 'Файлы также можно перетащить на панель телефона. Отправка требует подтверждения.', fileAccept: 'Принять предложение', fileDecline: 'Отклонить', fileDestination: 'Выбрать папку и получить', fileCancel: 'Остановить передачу', fileDone: 'Передача завершена, SHA-256 проверены', fileWaiting: 'Ждём подтверждения телефона', fileOffer: 'Телефон предлагает файлы', fileTransfer: 'Передача файлов', files: 'файлов', autoLinks: 'Автоматически открывать ссылки телефона', incomingURL: 'Ссылка с телефона', incomingText: 'Текст с телефона', openLink: 'Открыть ссылку', sendAI: 'Открыть черновик ИИ-сайта', dismiss: 'Убрать',
    },
    en: {
      inputPermissionDenied: 'Android denied control. If your phone has USB debugging (Security Settings), enable it. Then restart your phone and reconnect.',
      connectControl: 'Set up control', directRoute: 'Direct Android control', companionRoute: 'Mouse', directSetupHint: 'For mouse, keyboard and a dark phone display, choose your phone below. Use USB or Wireless debugging. macOS Screen Recording permission is not needed.', companionRouteHint: 'Approve screen sharing and control in Mouse on your phone.', companionLockedHelp: 'Turn on and unlock your phone, then resume sharing in Mouse. Android pauses sharing and control while locked.', companionAccessHelp: 'On your phone, open Mouse and choose Set up control. The app will guide you to Android Accessibility settings.', companionConsentHelp: 'Allow control for this connection in Mouse on your phone.', companionWaitingHelp: 'Waiting for phone controls to become ready.', companionLocalOff: 'Control is off in Mouse. Enable it for this connection.', resumeCompanion: 'Resume sharing', nextConnection: 'For the next connection',
      openPhone: 'Open phone', openAgain: 'Try again', readyPhone: 'Phone found — ready to open.', noCable: 'Connect without a cable', noCableHint: 'Android 11 or later · same Wi-Fi network', phoneSettings: 'Picture and control settings', inputOnSummary: 'Mouse and keyboard enabled.', inputOffSummary: 'Control is off.', displayOffSummary: 'The phone display will turn off.', displayOnSummary: 'The phone display will stay on.', usbHelp: 'How to allow a USB connection', usbHelpText: 'Connect your phone with a cable. In phone settings, enable Developer options → USB debugging. Unlock your phone and tap Allow in the debugging prompt.', developerHelp: 'Where to find Developer options', developerHelpText: 'Open phone settings → About phone → Build number and tap the number 7 times. Return to settings and find Developer options. Section names vary by phone.', wirelessGuide: 'Connect without a cable', wirelessStep1: 'Connect your Mac and phone to the same Wi-Fi network.', wirelessStep2: 'On your phone: Developer options → Wireless debugging. Turn it on.', wirelessStep3: 'Choose Pair device with QR code and scan the code below.', wirelessCameraHint: 'Scan this code from your phone’s Wireless debugging settings.', companionAlternative: 'Port app · phone display must stay on', cancelConnect: 'Cancel', connectFailed: 'Could not open your phone', retryHint: 'Check the message and choose Try again on the phone below.', stagePreparing: 'Preparing the connection in Mouse…', stageDevice: 'Checking phone authorization…', stagePush: 'Preparing screen sharing on your phone…', stageForward: 'Opening the phone connection…', stageServer: 'Starting screen sharing…', stageVideo: 'Waiting for your phone’s video…', stageControl: 'Connecting mouse and keyboard…', stageFirstFrame: 'Displaying the first frame…', startupTimeout: 'Your phone did not send an image in time. Unlock it, check debugging approval and try again.', connectionInterrupted: 'The connection was interrupted. Check your phone and try again.', deviceNotFound: 'Connect your phone with USB or choose the cable-free method.', currentConnection: 'Phone connection',
      title: 'Connect your phone', subtitle: 'To connect your phone, download Mouse.', close: 'Close Port menu',
      homeName: 'Mouse', homeTagline: 'Your phone in your Mouse workspace', homeNetwork: 'Keep your phone and Mac on the same Wi-Fi network.', homePermissions: 'Screen and controls', homeViewOnly: 'Screen connected · control is not enabled yet', homeEnable: 'Enable control in Mouse', homeInstallHint: 'Choose Connect your phone to show the QR for installing and connecting the app.', homeScreenHint: 'Keep your phone display on and unlocked while connected.', homeReady: 'You can now use your mouse and keyboard.',
      android: 'Android', iphone: 'iPhone', pairingTitle: 'Android debugging connection', pairingHint: 'Android 11 or later: enable Wireless debugging in Developer options to pair.',
      pairingStart: 'Wireless debugging QR', pairingStop: 'Hide QR', pairingUnavailable: 'QR pairing is unavailable', pairingUnavailableHint: 'This method needs ADB on your Mac. You can still choose an already connected phone window below.',
      pairingScan: 'On your phone, choose Pair device with QR code.', pairingOnly: 'After scanning, your phone will appear above. Choose Open phone.',
      pairingExpired: 'This code has expired. Create another when you are ready.', pairingWorking: 'Preparing pairing…', pairingPaired: 'Pairing approved. Choose Open phone in the device list above.', qrUnavailable: 'The QR code could not be displayed. Stop pairing and try again.',
      methodAndroid: 'First connection: connect your phone to your Mac with USB, enable USB debugging in Developer options and approve this Mac on your phone. Then choose “Connect over Wi-Fi” — Mouse will remember your phone.',
      directTitle: 'Your phone inside Mouse', directHint: 'Use apps with your mouse and keyboard while the phone’s physical display is off.', usb: 'USB', wireless: 'Wi-Fi', wirelessSetup: 'Connect over Wi-Fi', wirelessHint: 'Once connected, unplug the cable. Keep your Mac and phone on the same network.', savedDevices: 'Your phones', savedConnect: 'Connect without a cable', forget: 'Forget phone', finding: 'Looking for your phone…', wirelessWorking: 'Connecting over Wi-Fi…', wirelessReady: 'Wi-Fi is connected. You can unplug the cable.', savedHint: 'After a phone restart or network change, you may need USB again or to enable Wireless debugging.', screenOff: 'Turn phone display off', screenOffHint: 'The screen and controls stay in Mouse. The phone’s security lock is a separate feature.', screenOn: 'Turn phone display on', typingHint: 'To type in any language, Mouse pastes through the phone clipboard. Your Mac clipboard is not read automatically.', directStepUSB: 'Connect with USB', directStepUSBHint: 'Enable USB debugging once', directStepAllow: 'Approve your Mac', directStepAllowHint: 'Confirm the connection on your phone', directStepConnect: 'Open your phone', directStepConnectHint: 'Choose Wi-Fi or continue with USB', pastePhone: 'Paste text on your phone', pasteNeedsConsent: 'Allow clipboard sharing in Port settings to paste text from your Mac.',
      methodIphone: 'For a wireless connection, open the system iPhone Mirroring app. It runs in a separate Apple window. Direct iPhone QR connection inside Mouse is not available yet.', iphoneOpen: 'Open iPhone Mirroring', iphoneHint: 'Connect and control your iPhone in the Apple app. Use the separate method below to display a QuickTime window.',
      sources: 'Display a Mac window', refresh: 'Refresh windows', select: 'Show in grid', empty: 'Open the phone receiver window, then refresh this list.', permission: 'Allow Mouse to record your screen in macOS System Settings, then choose the window again.',
      example: 'Example arrangement', previewTitle: 'Your phone is a grid pane', previewText: 'Move the pane around the grid. Resize it. Hide it in the bottom tray while staying connected.', tabs: 'Your tabs', previewPhone: 'Phone',
      viewOnly: 'View only', noAudio: 'No audio', receiverOnly: 'Android supports a direct connection with control. A selected Mac receiver window and iPhone remain view only.',
      privacy: 'Only the selected Mac window is captured.', notifications: 'Calls and notifications', notificationsLater: 'Not available yet. Enabling them will be your choice.',
      sessions: 'Port screens', live: 'Streaming', connecting: 'Waiting for video…', stopped: 'Stream stopped', show: 'Show in grid', disconnect: 'Disconnect', hide: 'Hide in tray', hideHint: 'Hide in the bottom tray without disconnecting',
      back: 'Back', home: 'Home', recent: 'Recent apps', lock: 'Turn screen off', inputUnavailable: 'Control is unavailable for this source.',
      latency: 'Latency: —', latencyHint: 'This window adapter does not measure end-to-end phone latency.', fps: 'fps', fpsHint: 'Measured presentation rate; latest available measurement.',
      initial: '', starting: 'Opening your phone screen…', connected: 'Screen connected. Move or hide it without disconnecting.',
      blocked: 'Port is unavailable in private mode or while locked.', unavailable: 'Port is available on supported Macs only.', captureMissing: 'Window capture is unavailable in this environment.',
      lanTitle: 'Mouse for Android', lanStart: 'Connect your phone', lanStop: 'Cancel connection', lanHint: 'Scan the QR with your phone camera. Install Mouse, then return to the connection page.', lanSteps: 'Already installed? Scan the QR and choose Open Mouse.', lanLimit: 'Control requires permission on your phone. The app will guide you through setup.', lanUnavailable: 'The app connection is currently unavailable.', lanWorking: 'Preparing connection…', lanExpired: 'This QR has expired. Show a new code.', lanApprove: 'Codes match', lanCancel: 'Cancel connection', lanVerify: 'Compare the code in Mouse and Mouse', lanPhone: 'Approve the code and screen sharing on your phone', lanWaiting: 'Waiting for your phone',
      controlMenu: 'Phone actions', phoneInput: 'Type on your phone', inputHint: 'Click your phone screen, then type. Scroll with the wheel and drag to swipe.', inputGrant: 'Enable control in Mouse on your phone.', inputBusy: 'Your phone is still processing an action. Please wait.', inputTooLong: 'You can send up to 4096 bytes of text at once.', resume: 'Resume screen', resumeHint: 'Continue this connection without a new QR', unlockPhone: 'Unlock your phone to continue.', pausedPhone: 'Screen sharing is paused.', permissionPhoneScreen: 'Approve screen sharing in Mouse on your phone.', screenLatencyUnknown: 'Screen latency is not measured', progressQR: 'Download Mouse', progressQRHint: 'Scan the QR with your phone camera', progressCode: 'Connect to Mouse', progressCodeHint: 'Confirm the matching code', progressScreen: 'Allow screen and controls', progressScreenHint: 'Follow the steps in the app', connectionReady: 'Phone connected',
      retry: 'Reconnect', reconnectHint: 'Open the phone connection menu', tools: 'Settings', toolsHint: 'Phone connection and available settings', advanced: 'Other connection methods', windowMethod: 'Mac / QuickTime window capture', windowHint: 'Screen recording permission is only needed for this method. A direct Android connection does not use it.', captureRestart: 'macOS did not return its window list. If access is already enabled, quit and reopen Mouse, then refresh the list. Direct Android connection is available separately.',
      sourceEnded: 'The source stopped streaming.', source: 'Mac window', port: 'Port — phone in the grid', connectedCount: 'connected',
      devices: 'Connected Android devices', refreshDevices: 'Find phone', noDevices: 'No phone found yet. Connect USB or pair over Wi-Fi.', unauthorized: 'Approve debugging on the phone', offline: 'Disconnected', directConnect: 'Ready to connect', quality: 'Quality', economy: 'Efficient · 30 fps', balanced: 'Balanced · up to 60 fps', detail: 'Detailed · up to 60 fps', allowInput: 'Allow phone control', interactive: 'Control enabled', screenSleepHint: 'Turns the Android screen off; passcode locking follows the phone settings.', sidebar: 'Move to sidebar', sidebarHint: 'Move to the right sidebar without disconnecting', sessionOptions: 'For this connection', allowClipboard: 'Allow clipboard sharing', toPhone: 'Clipboard → phone', fromPhone: 'Clipboard ← phone', insertText: 'Paste text', textPlaceholder: 'Text for your phone', textHint: 'Pasting changes the phone clipboard and requires clipboard consent.', linkPlaceholder: 'https://…', sendLink: 'Open on phone', selectionAI: 'Selected text → AI website', copied: 'Clipboard transferred.', directMissing: 'Direct Android connection is unavailable in this environment.',
      companionTitle: 'Phone files and events', companionHint: 'The Port companion enables the direct data channel, calls and notifications. Compare the code on both screens first, then grant each permission on your phone.', companionInstall: 'Install and open Port', companionOpen: 'Open companion', companionStop: 'Disconnect companion', companionReady: 'Companion verified', companionWaiting: 'Confirm the match on your phone', companionVerify: 'Compare the code on both screens', companionMatch: 'Codes match', companionMismatch: 'Do not match', companionWork: 'Connecting companion…', notifyConsent: 'Request notifications', callsConsent: 'Request call events', permissionPhone: 'Delivery starts only after separate phone permission.', alertsEmpty: 'No new phone events.', ringing: 'Incoming call', offhook: 'Call active', idleCall: 'Call ended', dataTitle: 'Direct data channel', dataConnected: 'DataChannel connected', dataConnecting: 'Connecting devices…', dataMissing: 'Connect the companion and a direct network route to transfer files.', dataRetry: 'Retry connection', dataRtt: 'Data RTT', chooseFiles: 'Send files', chooseFolder: 'Send folder', dropHint: 'You can also drop files onto the phone pane. Sending requires approval.', fileAccept: 'Accept offer', fileDecline: 'Decline', fileDestination: 'Choose folder and receive', fileCancel: 'Stop transfer', fileDone: 'Transfer complete; SHA-256 verified', fileWaiting: 'Waiting for phone approval', fileOffer: 'Your phone is offering files', fileTransfer: 'File transfer', files: 'files', autoLinks: 'Automatically open phone links', incomingURL: 'Link from phone', incomingText: 'Text from phone', openLink: 'Open link', sendAI: 'Open AI website draft', dismiss: 'Dismiss',
    },
  };

  function createMousePortUI({N, show, activate = async () => {}, hide, status = () => {}, locale = () => 'ru', mediaDevices = root.navigator?.mediaDevices, document: doc = root.document} = {}) {
    if (typeof N?.port !== 'function' || N.platform && !['darwin', 'win32'].includes(N.platform)) {
      const unavailableButton = doc?.querySelector?.('#port-button');
      if (unavailableButton) unavailableButton.hidden = true;
      const noop = () => {};
      return {open: async () => false, close: noop, sync: async () => null, mount: noop, destroy: async () => {}, disconnect: async () => false, sessions: null};
    }
    const windows = N.platform === 'win32';
    const windowsCopy = {
      ru: {
        directSetupHint: 'Для мыши, клавиатуры и погашенного дисплея выберите телефон ниже. Подойдёт USB или беспроводная отладка.',
        wirelessStep1: 'Подключите компьютер и телефон к одной сети Wi-Fi.', homeNetwork: 'Телефон и компьютер должны быть в одной сети Wi-Fi.',
        pairingUnavailableHint: 'Для этого способа нужен ADB из полного пакета Mouse. Окно уже подключённого телефона можно выбрать ниже.',
        methodAndroid: 'Первое подключение: соедините телефон и компьютер кабелем USB, включите отладку по USB и подтвердите этот компьютер на телефоне. Затем выберите «Подключить по Wi-Fi».',
        wirelessHint: 'После подтверждения подключения кабель можно убрать. Компьютер и телефон должны быть в одной сети.',
        typingHint: 'Для текста на любых языках Mouse использует вставку через буфер телефона. Буфер компьютера автоматически не читается.',
        directStepAllowHint: 'Подтвердите этот компьютер на телефоне', pasteNeedsConsent: 'Разрешите обмен буфером в настройках Порта, чтобы вставить текст с компьютера.',
        sources: 'Показать окно компьютера', permission: 'Windows не предоставила выбранное окно. Откройте его и повторите выбор.',
        receiverOnly: 'Android можно подключить напрямую с управлением. Выбранное окно компьютера доступно в режиме просмотра.',
        privacy: 'Захватывается только выбранное окно.', unavailable: 'Порт доступен на поддерживаемых Mac и Windows.',
        windowMethod: 'Захват окна компьютера', windowHint: 'Выберите отдельное окно приложения. Прямое подключение Android работает отдельно.',
        captureRestart: 'Windows не вернула список окон. Откройте нужное окно и обновите список. Подключение Android доступно отдельно.', source: 'Окно компьютера'
      },
      en: {
        directSetupHint: 'For mouse, keyboard and a dark phone display, choose your phone below. Use USB or Wireless debugging.',
        wirelessStep1: 'Connect your computer and phone to the same Wi-Fi network.', homeNetwork: 'Keep your phone and computer on the same Wi-Fi network.',
        pairingUnavailableHint: 'This method needs ADB from the full Mouse package. You can still choose an already connected phone window below.',
        methodAndroid: 'First connection: connect your phone and computer with USB, enable USB debugging and approve this computer on your phone. Then choose Connect over Wi-Fi.',
        wirelessHint: 'Once connected, unplug the cable. Keep your computer and phone on the same network.',
        typingHint: 'To type in any language, Mouse pastes through the phone clipboard. Your computer clipboard is not read automatically.',
        directStepAllow: 'Approve your computer', pasteNeedsConsent: 'Allow clipboard sharing in Port settings to paste text from your computer.',
        sources: 'Display a computer window', permission: 'Windows did not provide the selected window. Open it and choose it again.',
        receiverOnly: 'Android supports a direct connection with control. A selected computer window is view only.',
        privacy: 'Only the selected window is captured.', unavailable: 'Port is available on supported Mac and Windows computers.',
        windowMethod: 'Computer window capture', windowHint: 'Choose a separate application window. A direct Android connection works independently.',
        captureRestart: 'Windows did not return its window list. Open the window and refresh the list. Direct Android connection is available separately.', source: 'Computer window'
      }
    };
    const macCopy = {
      ru: {
        subtitle: 'Подключите Android по Wi-Fi или USB и откройте его в комнате Mouse.',
        routes: 'Способ подключения', routeWifi: 'Wi-Fi', routeUsb: 'USB', routeApp: 'Через Mouse',
        wifiHint: 'Без кабеля. Один раз подтвердите Mac в настройках беспроводной отладки Android. Разрешение специальных возможностей для этого способа не требуется.',
        usbHint: 'Резервное подключение кабелем. Включите отладку по USB и подтвердите этот Mac на разблокированном телефоне.',
        appHint: 'Подключение через приложение Mouse по Wi-Fi. Android отдельно запрашивает разрешения экрана и управления.',
        permissionControl: 'Нужно разрешить управление на телефоне', screenNotStarted: 'Экран ещё не передаётся', screenStarted: 'Показ экрана разрешён',
        controlUnavailable: 'Служба управления не подключена', controlConsentMissing: 'Нужно согласие на управление', controlAvailable: 'Разрешение управления получено',
        screenLabel: 'Экран', controlLabel: 'Управление', permissionWaiting: 'Проверяем разрешения на телефоне…',
        wifiStep: 'Включите беспроводную отладку', wifiStepHint: 'Android 11 и новее · одна сеть Wi-Fi',
        wifiPair: 'Сопрягите с Mac', wifiPairHint: 'Сканируйте QR из настроек беспроводной отладки',
        chooseDeviceHint: 'Нажмите «Открыть телефон» в его карточке',
        companionAccessHelp: 'В Mouse на телефоне нажмите «Настроить управление». Если Android не позволяет включить службу, выберите здесь Wi-Fi или USB для прямого подключения.'
      },
      en: {
        subtitle: 'Connect Android over Wi-Fi or USB and open it in your Mouse room.',
        routes: 'Connection method', routeWifi: 'Wi-Fi', routeUsb: 'USB', routeApp: 'Through Mouse',
        wifiHint: 'No cable needed. Approve your Mac once in Android Wireless debugging settings. This method does not require Accessibility permission.',
        usbHint: 'Cable backup. Enable USB debugging and approve this Mac on your unlocked phone.',
        appHint: 'Connect through the Mouse app over Wi-Fi. Android asks for screen and control permissions separately.',
        permissionControl: 'Allow phone control on your phone', screenNotStarted: 'Screen sharing has not started', screenStarted: 'Screen sharing is allowed',
        controlUnavailable: 'Control service is not connected', controlConsentMissing: 'Phone control consent is needed', controlAvailable: 'Phone control permission is granted',
        screenLabel: 'Screen', controlLabel: 'Control', permissionWaiting: 'Checking phone permissions…',
        wifiStep: 'Enable Wireless debugging', wifiStepHint: 'Android 11 or later · same Wi-Fi network',
        wifiPair: 'Pair with your Mac', wifiPairHint: 'Scan the QR from Wireless debugging settings',
        chooseDeviceHint: 'Choose Open phone on its device card',
        companionAccessHelp: 'In Mouse on your phone, choose Set up control. If Android blocks the service, choose Wi-Fi or USB here for a direct connection.'
      }
    };
    const c = () => { const language = (typeof locale === 'function' ? locale() : locale) === 'en' ? 'en' : 'ru'; return {...COPY[language], ...(windows ? windowsCopy[language] : macCopy[language])}; };
    const make = (tag, className, text) => { const node = doc.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
    const button = doc.querySelector('#port-button');
    const dialog = make('dialog', 'port-dialog');
    dialog.id = 'port-dialog';
    dialog.setAttribute('aria-labelledby', 'port-title');
    dialog.innerHTML = `
      <div class="port-dialog-head"><div class="port-brand"><span class="port-brand-mark" aria-hidden="true"><img src="mouse-head.svg" alt=""></span><span>Mouse Port</span><span class="port-platform">macOS</span></div><button type="button" class="port-close" data-port-action="close">×</button></div>
      <div class="port-intro"><h1 id="port-title" data-port-copy="title"></h1><p data-port-copy="subtitle"></p></div>
      <div class="port-dialog-body">
        <section class="port-connect" aria-label="Подключение телефона">
          <div class="port-methods" role="tablist" aria-label="Телефон"><button type="button" role="tab" id="port-method-android" aria-controls="port-method-content" data-port-method="android">Android</button><button type="button" role="tab" id="port-method-iphone" aria-controls="port-method-content" data-port-method="iphone">iPhone</button></div>
          <div id="port-method-content" role="tabpanel">
          <section class="port-direct">
            <div class="port-direct-intro"><span class="port-direct-symbol" aria-hidden="true"><svg viewBox="0 0 56 40"><rect x="2" y="7" width="30" height="22" rx="3"/><path d="M10 34h14M17 29v5M29 18h10m-3-3 3 3-3 3"/><rect x="39" y="2" width="15" height="35" rx="4"/><path d="M44 31h5"/></svg></span><div><h2 data-port-copy="directTitle"></h2><p data-port-copy="directHint"></p></div></div>
            <p class="port-method-note"></p><p class="port-control-route-note" data-port-copy="directSetupHint" hidden></p>
            <div class="port-connection-feedback" hidden><strong></strong><p></p><button type="button" data-port-action="cancel-connect" data-port-copy="cancelConnect" hidden></button></div>
            <div class="port-source-head"><h2 data-port-copy="devices"></h2><button type="button" data-port-action="devices" data-port-copy="refreshDevices"></button></div>
            <div class="port-devices"></div>
            <section class="port-saved" hidden><h3 data-port-copy="savedDevices"></h3><div class="port-saved-devices"></div><p data-port-copy="savedHint"></p></section>
            <div class="port-no-device-help"><button type="button" class="port-no-cable" data-port-action="wireless-guide" data-port-copy="noCable"></button><small data-port-copy="noCableHint"></small><details class="port-usb-help"><summary data-port-copy="usbHelp"></summary><p data-port-copy="usbHelpText"></p><p data-port-copy="developerHelpText"></p></details></div>
            <p class="port-settings-summary"></p><details class="port-picture-settings"><summary data-port-copy="phoneSettings"></summary>
            <div class="port-direct-options"><label><span data-port-copy="quality"></span><select class="port-quality"><option value="economy" data-port-copy="economy"></option><option value="balanced" selected data-port-copy="balanced"></option><option value="detail" data-port-copy="detail"></option></select></label><label class="port-check"><input type="checkbox" class="port-allow-input" checked><span data-port-copy="allowInput"></span></label><label class="port-check"><input type="checkbox" class="port-screen-off" checked><span data-port-copy="screenOff"></span></label></div>
            <p class="port-display-hint" data-port-copy="screenOffHint"></p><p class="port-typing-hint" data-port-copy="typingHint"></p></details>
          </section>
          <section class="port-iphone" hidden><button type="button" data-port-action="iphone-mirroring" data-port-copy="iphoneOpen"></button><p class="port-iphone-note" data-port-copy="methodIphone"></p><p data-port-copy="iphoneHint"></p></section>
          <details class="port-advanced"><summary data-port-copy="advanced"></summary>
            <section class="port-wireless-guide"><h3 data-port-copy="wirelessGuide"></h3><ol><li data-port-copy="wirelessStep1"></li><li data-port-copy="wirelessStep2"></li><li data-port-copy="wirelessStep3"></li></ol><details><summary data-port-copy="developerHelp"></summary><p data-port-copy="developerHelpText"></p></details><p data-port-copy="wirelessCameraHint"></p></section>
            <div class="port-pairing"><div class="port-qr" role="img" aria-label="Сопряжение Android"><span class="port-qr-placeholder" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><rect x="21" y="11" width="23" height="42" rx="6"/><path d="M29 46h7M17 22a24 24 0 0 0-5 13m37-13a24 24 0 0 1 5 13M12 16a32 32 0 0 0-7 20m49-20a32 32 0 0 1 7 20" stroke-linecap="round"/></svg></span></div><div class="port-pairing-copy"><strong data-port-copy="pairingTitle"></strong><p class="port-pairing-hint"></p><button type="button" class="port-pairing-action" data-port-action="pairing"></button></div></div>
            <p class="port-pairing-note"></p>
          <details class="port-companion-method"><summary data-port-copy="companionAlternative"></summary><section class="port-wireless" hidden><div class="port-wireless-main"><div class="port-lan-qr port-qr" role="img"><span class="port-lan-qr-empty" aria-hidden="true">QR</span></div><div class="port-wireless-copy"><h2 data-port-copy="lanTitle"></h2><p data-port-copy="lanHint"></p><button type="button" class="port-lan-action" data-port-action="lan-start" data-port-copy="lanStart"></button></div></div><p class="port-lan-steps" data-port-copy="lanSteps"></p><p class="port-lan-limit" data-port-copy="lanLimit"></p><p class="port-lan-status" role="status"></p><div class="port-lan-sas" hidden><strong data-port-copy="lanVerify"></strong><output></output><p class="port-lan-sas-status"></p><div class="port-tools"><button type="button" data-port-action="lan-approve" data-port-copy="lanApprove"></button><button type="button" data-port-action="lan-stop" data-port-copy="lanCancel"></button></div></div></section>
          </details></details></div>
          <details class="port-window-method"><summary data-port-copy="windowMethod"></summary><p class="port-window-hint" data-port-copy="windowHint"></p>
          <div class="port-source-head"><h2 data-port-copy="sources"></h2><button type="button" class="port-refresh" data-port-action="refresh"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 7.5A7 7 0 1 0 17 12M16.5 3v4.5H12"/></svg><span data-port-copy="refresh"></span></button></div>
          <div class="port-sources"></div>
          <p class="port-local-note"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2 6 2.5v5c0 4-6 8-6 8s-6-4-6-8v-5Z"/><path d="m7 9 2 2 4-4"/></svg><span data-port-copy="privacy"></span></p></details>
        </section>
        <section class="port-preview" aria-label="Пример размещения телефона">
          <span class="port-example-label" data-port-copy="example"></span>
          <div class="port-example-window" aria-hidden="true"><div class="port-example-toolbar"><i></i><i></i><i></i><span>Mouse</span><b>+</b></div><div class="port-example-grid"><div class="port-example-page"><span class="port-example-page-title" data-port-copy="tabs"></span><div class="port-example-landscape"><i></i></div><span class="port-example-line"></span><span class="port-example-line short"></span></div><div class="port-example-page port-example-notes"><span class="port-example-dot"></span><span class="port-example-line"></span><span class="port-example-line short"></span><span class="port-example-line"></span></div><div class="port-example-phone-pane"><div class="port-example-phone"><span class="port-example-island"></span><span class="port-example-time">9:41</span><div class="port-example-orbit"></div><div class="port-example-apps"><i></i><i></i><i></i><i></i></div><span class="port-example-home"></span></div><span class="port-example-phone-title" data-port-copy="previewPhone"></span></div></div><div class="port-example-footer"><span>●</span><i></i><i></i><i></i><b>Port</b></div></div>
          <h2 data-port-copy="previewTitle"></h2><p class="port-preview-description" data-port-copy="previewText"></p>
          <ol class="port-connect-progress" aria-live="polite"><li data-port-step="qr"><span>1</span><div><strong data-port-copy="progressQR"></strong><small data-port-copy="progressQRHint"></small></div></li><li data-port-step="code"><span>2</span><div><strong data-port-copy="progressCode"></strong><small data-port-copy="progressCodeHint"></small></div></li><li data-port-step="screen"><span>3</span><div><strong data-port-copy="progressScreen"></strong><small data-port-copy="progressScreenHint"></small></div></li></ol>
          <p class="port-progress-note" role="status"></p>
        </section>
      </div>
      <section class="port-connected" hidden><h2 data-port-copy="sessions"></h2><div class="port-session-list"></div></section>
      <section class="port-session-options" hidden><h2 data-port-copy="sessionOptions"></h2><div class="port-consents"><label class="port-check"><input type="checkbox" data-port-consent="input"><span data-port-copy="allowInput"></span></label><label class="port-check"><input type="checkbox" data-port-consent="clipboard"><span data-port-copy="allowClipboard"></span></label><label class="port-check"><input type="checkbox" data-port-consent="autoLinks"><span data-port-copy="autoLinks"></span></label></div><div class="port-tools"><button type="button" data-port-action="clipboard-to" data-port-copy="toPhone"></button><button type="button" data-port-action="clipboard-from" data-port-copy="fromPhone"></button><button type="button" data-port-action="selection-ai" data-port-copy="selectionAI"></button></div><div class="port-text-tools"><textarea class="port-input-text" rows="2" maxlength="16000"></textarea><button type="button" data-port-action="input-text" data-port-copy="insertText"></button><small data-port-copy="textHint"></small></div><form class="port-link-tools"><input class="port-input-link" type="url" maxlength="8192" required><button type="submit" data-port-copy="sendLink"></button></form>
        <div class="port-companion"><h2 data-port-copy="companionTitle"></h2><p class="port-companion-hint" data-port-copy="companionHint"></p><div class="port-tools"><button type="button" data-port-action="companion-install" data-port-copy="companionInstall"></button><button type="button" data-port-action="companion-start" data-port-copy="companionOpen"></button><button type="button" data-port-action="companion-stop" data-port-copy="companionStop"></button></div><div class="port-companion-status" role="status"></div><div class="port-sas" hidden><strong class="port-sas-label"></strong><output class="port-sas-code"></output><div class="port-tools"><button type="button" data-port-action="companion-approve" data-port-copy="companionMatch"></button><button type="button" data-port-action="companion-reject" data-port-copy="companionMismatch"></button></div></div><div class="port-consents"><label class="port-check"><input type="checkbox" data-port-alert="notifications"><span data-port-copy="notifyConsent"></span></label><label class="port-check"><input type="checkbox" data-port-alert="calls"><span data-port-copy="callsConsent"></span></label></div><p class="port-companion-hint" data-port-copy="permissionPhone"></p><div class="port-call-status" hidden></div><div class="port-event-list"></div></div>
        <div class="port-data"><div class="port-source-head"><h2 data-port-copy="dataTitle"></h2><button type="button" data-port-action="data-retry" data-port-copy="dataRetry"></button></div><p class="port-data-status"></p><div class="port-tools"><button type="button" data-port-action="file-choose" data-port-copy="chooseFiles"></button><button type="button" data-port-action="folder-choose" data-port-copy="chooseFolder"></button></div><p class="port-companion-hint" data-port-copy="dropHint"></p><div class="port-file-status" hidden><strong></strong><p></p><progress max="1" value="0"></progress><ul class="port-file-names"></ul><div class="port-tools"><button type="button" data-port-action="file-accept" data-port-copy="fileAccept"></button><button type="button" data-port-action="file-decline" data-port-copy="fileDecline"></button><button type="button" data-port-action="file-receive" data-port-copy="fileDestination"></button><button type="button" data-port-action="file-cancel" data-port-copy="fileCancel"></button></div></div><div class="port-incoming-texts"></div></div>
      </section>
      <div class="port-dialog-status" role="status" aria-live="polite"></div>`;
    // Keep unrelated capture choosers parked. Mac explicitly exposes the two
    // direct transports alongside the Android app's permission-based route.
    const connect = dialog.querySelector('.port-connect');
    const legacy = make('div', 'port-legacy'); legacy.hidden = true; legacy.inert = true;
    const wireless = dialog.querySelector('.port-wireless');
    const identity = make('div', 'port-home-identity');
    identity.innerHTML = '<span class="port-home-mark" aria-hidden="true"><img src="mouse-head.svg" alt=""></span><div><h2 data-port-copy="homeName"></h2><p data-port-copy="homeTagline"></p></div><span class="port-home-platform">Android</span>';
    const intro = make('p', 'port-home-install'); intro.dataset.portCopy = 'homeInstallHint';
    const network = make('p', 'port-home-network'); network.dataset.portCopy = 'homeNetwork';
    const screenNote = make('p', 'port-home-screen-note'); screenNote.dataset.portCopy = 'homeScreenHint';
    const controls = make('section', 'port-home-control'); controls.hidden = true;
    controls.innerHTML = '<h3 data-port-copy="homePermissions"></h3><strong class="port-home-control-state" role="status"></strong><p class="port-home-control-hint"></p><button type="button" data-port-action="home-enable" data-port-copy="homeEnable" hidden></button><button type="button" data-port-action="home-resume" data-port-copy="resumeCompanion" hidden></button>';
    wireless.prepend(intro);
    wireless.append(network, controls, screenNote);
    wireless.append(wireless.querySelector('.port-lan-action'));
    for (const node of [...connect.children]) legacy.append(node);
    connect.append(identity, wireless, legacy);
    if (!windows) {
      const routes = make('div', 'port-routes'); routes.setAttribute('role', 'tablist');
      for (const [route, copy] of [['wifi','routeWifi'],['usb','routeUsb'],['app','routeApp']]) {
        const choice = make('button'); choice.type = 'button'; choice.dataset.portRoute = route;
        choice.dataset.portCopy = copy; choice.id = 'port-route-' + route;
        choice.setAttribute('role','tab'); choice.setAttribute('aria-controls', route === 'app' ? 'port-app-route' : 'port-direct-route'); routes.append(choice);
      }
      const hint = make('p','port-route-hint');
      const direct = make('section','port-direct-route'); direct.id = 'port-direct-route'; direct.setAttribute('role','tabpanel');
      direct.append(dialog.querySelector('.port-advanced'), dialog.querySelector('.port-direct'));
      // The empty old companion disclosure is not another connection route.
      legacy.append(direct.querySelector('.port-companion-method'));
      wireless.id = 'port-app-route'; wireless.setAttribute('role','tabpanel'); wireless.setAttribute('aria-labelledby','port-route-app');
      connect.insertBefore(routes,wireless); connect.insertBefore(hint,wireless); connect.insertBefore(direct,wireless);
      const permissions = make('dl','port-permission-status');
      permissions.innerHTML = '<div><dt data-port-copy="screenLabel"></dt><dd class="port-screen-status"></dd></div><div><dt data-port-copy="controlLabel"></dt><dd class="port-control-status"></dd></div>';
      controls.insertBefore(permissions,controls.querySelector('.port-home-control-hint'));
    }
    doc.body.append(dialog);
    const parking = make('div', 'port-parking');
    parking.setAttribute('aria-hidden', 'true');
    parking.inert = true;
    doc.body.append(parking);
    const tooltip = make('div', 'port-control-tooltip');
    tooltip.id = 'port-control-tooltip'; tooltip.setAttribute('role', 'tooltip'); tooltip.hidden = true;
    doc.body.append(tooltip);
    let tooltipOwner = null;
    const hideTooltip = () => { tooltip.hidden = true; tooltipOwner = null; };
    function showTooltip(owner) {
      if (!owner || !owner.dataset.portTooltip || owner.closest('.port-parking') || owner.closest('[hidden]')) return hideTooltip();
      tooltipOwner = owner; tooltip.textContent = owner.dataset.portTooltip; tooltip.hidden = false;
      const rect = owner.getBoundingClientRect(), bounds = tooltip.getBoundingClientRect();
      const width = doc.documentElement.clientWidth, height = doc.documentElement.clientHeight;
      tooltip.style.left = Math.max(8, Math.min(width - bounds.width - 8, rect.left + (rect.width - bounds.width) / 2)) + 'px';
      const top = rect.bottom + bounds.height + 8 < height ? rect.bottom + 6 : rect.top - bounds.height - 6;
      tooltip.style.top = Math.max(8, top) + 'px';
    }
    function tooltipTarget(event) { return event.target.closest?.('[data-port-tooltip]') || null; }
    const onTooltipPointer = event => { const owner = tooltipTarget(event); if (owner !== tooltipOwner) showTooltip(owner); };
    const onTooltipFocus = event => showTooltip(tooltipTarget(event));
    doc.addEventListener('pointermove', onTooltipPointer, true);
    doc.addEventListener('focusin', onTooltipFocus, true);
    doc.addEventListener('pointerdown', hideTooltip, true);
    doc.addEventListener('scroll', hideTooltip, true);
    function controlLabel(control, label, hint = label) {
      control.setAttribute('aria-label', label); control.title = hint;
      const holder = control.closest('.port-control-wrap') || control;
      holder.dataset.portTooltip = hint;
      if (tooltipOwner === holder) showTooltip(holder);
      control.setAttribute('aria-describedby', tooltip.id);
    }
    const $ = selector => dialog.querySelector(selector);
    const views = new Map(), rows = new Map();
    let state = {available: false, private: false, locked: false, sessions: [], pairing: {available: false, status: 'idle'}};
    let method = 'android', busy = false, pairingBusy = false, opening = false, destroyed = false, observed = 0, lifecycle = 0, qrKey = '', expiryTimer = null;
    let bindings = [], sources = [], devices = [], savedDevices = [], devicesBusy = false, devicesRevision = 0, wirelessBusy = false, companionBusy = false, notice = '', unsubscribe, selection = null;
    let incomingTexts = [], lanKey = '', lanBusy = false, lanVideoTask = null, lastFailure = null, directSetup = false;
    let connectionRoute = windows ? 'app' : 'wifi';
    const blocked = () => state.private || state.locked || !state.available;
    const safe = operation => Promise.resolve().then(operation).catch(error => { if (!destroyed) report(error?.message || String(error)); });
    function report(message) { notice = String(message || '').slice(0, 700); $('.port-dialog-status').textContent = notice; status(notice); }
    function stageText(info) {
      const keys = {preparing: 'stagePreparing', device: 'stageDevice', push: 'stagePush', forward: 'stageForward', server: 'stageServer', video: 'stageVideo', control: 'stageControl', 'first-frame': 'stageFirstFrame', ready: 'connected'};
      return c()[keys[info?.connectionStage] || 'starting'];
    }
    function connectionError(error, info) {
      if(info?.status==='error'&&info.failure?.code==='android-input-permission-denied')return c().inputPermissionDenied;
      const saved = info?.status === 'error' && (info.failure?.message || info.message);
      return String(saved || lastFailure?.message || error?.message || c().connectionInterrupted).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '').slice(0, 700);
    }
    function renderConnection() {
      const info = selection?.info && state.sessions.find(item => item.id === selection.info.id);
      const waiting = !!selection && !selection.cancelled && !lastFailure;
      const feedback = $('.port-connection-feedback'); feedback.hidden = !waiting && !lastFailure;
      feedback.dataset.phase = waiting ? 'connecting' : 'error';
      feedback.setAttribute('role', waiting ? 'status' : 'alert');
      feedback.querySelector('strong').textContent = waiting ? info?.title || c().currentConnection : c().connectFailed;
      feedback.querySelector('p').textContent = waiting ? stageText(info) : lastFailure?.message || '';
      const cancel = $('[data-port-action="cancel-connect"]'); cancel.hidden = !waiting;
      $('.port-no-device-help').hidden = devices.length > 0;
      $('.port-control-route-note').hidden = !directSetup;
      $('.port-direct-intro').hidden = !!devices.length || !!savedDevices.length;
      $('.port-method-note').textContent = devices.some(device => device.authorized) ? c().readyPhone : devices.some(device => device.state === 'unauthorized') ? c().unauthorized : c().deviceNotFound;
      $('.port-settings-summary').textContent = c().nextConnection + ': ' + ($('.port-allow-input').checked ? c().inputOnSummary : c().inputOffSummary) + ' ' + ($('.port-allow-input').checked && $('.port-screen-off').checked ? c().displayOffSummary : c().displayOnSummary);
      dialog.dataset.phoneReady = String(devices.some(device => device.authorized));
    }
    function waitForPicture(record, attempt) {
      return new Promise((resolve, reject) => {
        const check = () => {
          const current = state.sessions.find(info => info.id === record.id);
          if (attempt.cancelled || destroyed || blocked() || sessions.get(record.id) !== record || current?.status === 'error') return reject(Error(connectionError(record.error, current)));
          if (record.status === 'live') return resolve(record);
          if (Date.now() >= attempt.deadline) return reject(Error(c().startupTimeout));
          attempt.frameTimer = setTimeout(check, 25);
        }; check();
      });
    }
    const rtc = typeof root.createMousePortWebRTC === 'function' ? root.createMousePortWebRTC({N}) : null;
    const call = (action, args) => rtc ? rtc.call(action, args) : N.port(action, args);

    const onSessionChange = record => {
      if (destroyed) return;
      if (record.error) { lastFailure = {id: record.id, captureId: record.captureId, message: connectionError(record.error, state.sessions.find(info => info.id === record.id))}; report(lastFailure.message); }
      else if (record.status === 'live' && !record.announced) { record.announced = true; lastFailure = null; report(c().connected); }
      else if (record.reason === 'source-ended') report(c().sourceEnded);
      mount(bindings); render();
    };
    const windowSessions = root.createMousePortSessions({
      capture: options => { if (!mediaDevices?.getDisplayMedia) throw Error(c().captureMissing); return mediaDevices.getDisplayMedia(options); },
      createVideo: () => { const video = make('video', 'port-video'); video.setAttribute('aria-label', c().viewOnly); return video; },
      notify: call,
      onChange: onSessionChange,
    });
    const directAvailable = typeof root.createMousePortAndroidSessions === 'function' && typeof N.onPortVideo === 'function';
    const androidSessions = directAvailable ? root.createMousePortAndroidSessions({notify: call, subscribe: callback => rtc ? rtc.subscribeVideo(callback) : N.onPortVideo(callback), createCanvas: () => make('canvas', 'port-video port-android-video'), onChange: onSessionChange}) : null;
    const sessions = androidSessions ? root.createMousePortSessionHub(windowSessions, androidSessions) : windowSessions;
    const activeAndroid = () => state.sessions.find(info => info.adapter === 'android-direct' && info.status === 'live') || null;
    const captureArgs = info => ({id: info.id, captureId: info.captureId});
    const data = typeof root.createMousePortData === 'function' && typeof N.onPortEvent === 'function' ? root.createMousePortData({N, notify: call,
      onChange: record => { if (destroyed) return; if (record.message) report(record.message); render(); },
      onText: value => { if (destroyed || blocked()) return; incomingTexts = [...incomingTexts.filter(item => item.requestId !== value.requestId), value].slice(-8); render(); },
    }) : null;

    function formatMetrics(record) {
      const s = record?.stats;
      if (!s || !s.width || !s.height) return '—';
      return `${s.width} × ${s.height}${Number.isFinite(s.fps) ? ` · ${s.fps} ${c().fps}` : ''}`;
    }

    const isLan = info => info?.adapter === 'android-lan';
    const phonePaused = info => isLan(info) && !!info.captureId && !['error','stopped'].includes(info.status) && (info.status === 'paused' || ['locked', 'paused', 'permission-required', 'stopped'].includes(info.screenState) || info.phoneControl?.locked === true);
    function companionHelp(info) {
      const control = info?.phoneControl;
      if (control?.locked || info?.screenState === 'locked') return {reason: 'locked', text: c().companionLockedHelp};
      if (control?.needsScreenPermission || info?.screenState === 'permission-required') return {reason: 'screen-permission', text: c().permissionPhoneScreen};
      if (!control) return {reason: 'waiting', text: c().companionWaitingHelp};
      if (!control.available) return {reason: 'accessibility', text: c().companionAccessHelp};
      if (!control.consent) return {reason: 'phone-consent', text: c().companionConsentHelp};
      if (!windows && !info?.captureId && !control.screenReady) return {reason: 'screen-permission', text: c().permissionPhoneScreen};
      if (phonePaused(info) || !control.screenReady) return {reason: 'paused', text: c().pausedPhone};
      if (!control.enabled) return {reason: 'waiting', text: c().companionWaitingHelp};
      if (info.capabilities?.input !== true) return {reason: 'waiting', text: c().companionWaitingHelp};
      if (!info.consents?.input) return {reason: 'local-consent', text: c().companionLocalOff};
      return {reason: 'ready', text: c().inputHint};
    }
    function routeLabel(info) {
      if (isLan(info)) return c().companionRoute;
      if (info?.adapter !== 'android-direct') return '';
      const transport = info.transport === 'usb' ? c().usb : info.transport === 'wifi' ? c().wireless : '';
      return [c().directRoute, transport].filter(Boolean).join(' · ');
    }
    async function openControlConnection(id) {
      if (!isLan(state.sessions.find(info => info.id === id)) || blocked() || destroyed || busy) return;
      const view = views.get(id); if (view) { cancelGesture(view); view.menuOpen = false; }
      connectionRoute = 'app'; directSetup = false; method = 'android'; lastFailure = null; notice = '';
      await open();
      if (destroyed || blocked() || !dialog.open) return;
      render();
      $('.port-home-control').scrollIntoView({block: 'nearest'});
    }
    const textBytes = value => new TextEncoder().encode(value).length;
    function controlledRecord(id, requireMounted = true) {
      const info = state.sessions.find(value => value.id === id), record = sessions.get(id);
      return !blocked() && (!requireMounted || views.get(id)?.mounted === true) && ['android-direct','android-lan'].includes(info?.adapter) && info.status === 'live' && !phonePaused(info) && info.capabilities?.input === true && info.consents?.input === true && (!isLan(info) || info.phoneControl?.available === true && info.phoneControl?.consent === true && info.phoneControl?.enabled === true && info.phoneControl?.screenReady === true && !info.phoneControl?.needsScreenPermission) && record?.status === 'live' && info.captureId === record.captureId ? record : null;
    }
    function inputNotice(id, message) {
      const view = views.get(id); if (!view) return;
      clearTimeout(view.noticeTimer); const notice = view.node.querySelector('.port-input-notice'); notice.textContent = String(message || '').slice(0,300); notice.hidden = !message;
      if (message) view.noticeTimer = setTimeout(() => { notice.hidden = true; }, 4500);
      report(message);
    }
    function queueInput(id, input) {
      const terminal = input.kind === 'touch' && ['up','cancel'].includes(input.action);
      const record = controlledRecord(id, input.action !== 'cancel'); if (!record) return false;
      if (input.kind === 'text' && (!input.text || textBytes(input.text) > 4096)) { if (input.text) inputNotice(id,c().inputTooLong); return false; }
      if (!isLan(record.info)) {
        const queue = record.directQueue ||= [], last = queue[queue.length - 1];
        if (input.kind === 'touch' && input.action === 'move' && last?.kind === 'touch' && last.action === 'move') queue[queue.length - 1] = input;
        else if (input.kind === 'scroll' && last?.kind === 'scroll' && last.width === input.width && last.height === input.height) {
          Object.assign(last, {x:input.x,y:input.y,hScroll:Math.max(-1,Math.min(1,last.hScroll+input.hScroll)),vScroll:Math.max(-1,Math.min(1,last.vScroll+input.vScroll))});
        } else if (input.kind === 'text' && last?.kind === 'text' && textBytes(last.text + input.text) <= 4096) last.text += input.text;
        else if (queue.length < (terminal ? 32 : 30)) queue.push(input);
        else { inputNotice(id,c().inputBusy); return false; }
        if (record.directSending) return true;
        record.directSending = true;
        void (async () => {
          try {
            while (queue.length && controlledRecord(id, false) === record) {
              const next = queue.shift(), terminal = next.kind === 'touch' && next.action === 'cancel';
              if (!views.get(id)?.mounted && !terminal) continue;
              const sequence = record.inputSequence = (record.inputSequence || 0) + 1;
              const args = {id,captureId:record.captureId,sequence,...next};
              if(next.kind==='touch'&&['down','move'].includes(next.action))record.directTouch={x:next.x,y:next.y,width:next.width,height:next.height};
              if (next.kind === 'text') await call('android-type', {id,captureId:record.captureId,sequence,text:next.text});
              else if (next.kind === 'paste') await call('android-paste', {id,captureId:record.captureId,text:next.text});
              else await call('android-input',args);
              if(next.kind==='touch'&&['up','cancel'].includes(next.action))record.directTouch=null;
            }
          } catch (error) {
            if (sessions.get(id) === record) inputNotice(id,error.message);
            if(record.directTouch&&controlledRecord(id,false)===record){const at=record.directTouch;record.directTouch=null;try{await call('android-input',{id,captureId:record.captureId,sequence:record.inputSequence=(record.inputSequence||0)+1,kind:'touch',action:'cancel',...at});}catch{}}
          } finally { queue.length = 0; record.directSending = false; }
        })();
        return true;
      }
      const queue = record.inputQueue ||= [];
      if(input.kind==='touch'&&input.action==='down')for(let i=queue.length-1;i>=0;i--)if(queue[i].kind==='touch'&&queue[i].action==='move')queue.splice(i,1);
      const last = queue[queue.length - 1];
      const pendingMove = input.kind === 'touch' && input.action === 'move' ? queue.findIndex(item => item.kind === 'touch' && item.action === 'move') : -1;
      if (pendingMove >= 0) queue[pendingMove] = input;
      else if (input.kind === 'text' && last?.kind === 'text' && textBytes(last.text + input.text) <= 4096) last.text += input.text;
      else if (queue.length < (terminal ? 16 : 14)) queue.push(input);
      else { inputNotice(id,c().inputBusy); return false; }
      if (record.inputSending) return true;
      record.inputSending = true;
      void (async () => {
        try {
          while (queue.length && controlledRecord(id, false) === record) {
            const next = queue.shift();
            if (!views.get(id)?.mounted && !(next.kind === 'touch' && next.action === 'cancel')) continue;
            const cancellation = record.inputCancellation || 0;
            try {
              const result = await call('lan-input', {id,captureId:record.captureId,sequence:record.inputSequence = (record.inputSequence || 0) + 1,...next});
              if ((record.inputCancellation || 0) !== cancellation) continue;
              if (result?.ok === false) { if (controlledRecord(id) === record) inputNotice(id,result.message || result.reason || c().inputUnavailable); queue.length=0; break; }
            } catch (error) {
              if ((record.inputCancellation || 0) !== cancellation) continue;
              if (controlledRecord(id) === record) inputNotice(id,error.message);
              queue.length=0; break;
            }
          }
        } finally { queue.length = 0; record.inputSending = false; }
      })();
      return true;
    }
    function point(view, event, clamp = false) {
      const record = controlledRecord(view.id); if (!record?.streamWidth || !record.streamHeight || record.video.width !== record.streamWidth || record.video.height !== record.streamHeight) return null;
      const rect = record.video.getBoundingClientRect(), ratio = Math.min(rect.width / record.streamWidth, rect.height / record.streamHeight);
      if (!Number.isFinite(ratio) || ratio <= 0) return null;
      const width = record.streamWidth * ratio, height = record.streamHeight * ratio;
      let x = (event.clientX - rect.left - (rect.width - width) / 2) / width, y = (event.clientY - rect.top - (rect.height - height) / 2) / height;
      if (!clamp && (x < 0 || y < 0 || x > 1 || y > 1)) return null;
      return {x:Math.min(1,Math.max(0,x)),y:Math.min(1,Math.max(0,y)),width:record.streamWidth,height:record.streamHeight};
    }
    function beginGesture(view, event) {
      if (!event.isTrusted || event.button !== 0 || view.gesture || event.target.closest('button')) return;
      const at = point(view,event), record = controlledRecord(view.id); if (!at || !record) return;
      event.preventDefault();event.stopPropagation();
      if (!queueInput(view.id,{kind:'touch',action:'down',...at})) return;
      view.gesture = {pointerId:event.pointerId,at,frame:null,pending:null,captureId:record.captureId};
      event.currentTarget.setPointerCapture(event.pointerId);
      view.node.querySelector('.port-keyboard-input').focus({preventScroll:true});
    }
    function moveGesture(view,event) {
      const gesture = view.gesture; if (!event.isTrusted || !gesture || gesture.pointerId !== event.pointerId) return;
      event.preventDefault();event.stopPropagation(); const at = point(view,event,true);
      if (!at || at.width !== gesture.at.width || at.height !== gesture.at.height || controlledRecord(view.id)?.captureId !== gesture.captureId) return cancelGesture(view);
      gesture.at = at;
      gesture.pending=at; if (gesture.frame !== null) return;
      gesture.frame=root.requestAnimationFrame(()=>{gesture.frame=null;if(view.gesture!==gesture||!gesture.pending)return;const position=gesture.pending;gesture.pending=null;queueInput(view.id,{kind:'touch',action:'move',...position});});
    }
    function endGesture(view,event,cancelled) {
      const gesture=view.gesture;if(!gesture||gesture.pointerId!==event.pointerId)return;
      event.preventDefault();event.stopPropagation();
      if(cancelled){cancelGesture(view);try{event.currentTarget.releasePointerCapture(event.pointerId);}catch{}return;}
      const at=point(view,event,true)||gesture.at;
      if(gesture.frame!==null)root.cancelAnimationFrame(gesture.frame);view.gesture=null;
      if(controlledRecord(view.id)?.captureId===gesture.captureId&&at.width===gesture.at.width&&at.height===gesture.at.height){
        if(!cancelled&&gesture.pending)queueInput(view.id,{kind:'touch',action:'move',...gesture.pending});
        queueInput(view.id,{kind:'touch',action:cancelled?'cancel':'up',...at});
      }
      try{event.currentTarget.releasePointerCapture(event.pointerId);}catch{}
    }
    function cancelGesture(view, cancelPending = false) {
      const gesture=view.gesture;view.gesture=null;
      const record=sessions.get(view.id),info=state.sessions.find(item=>item.id===view.id);
      if(!destroyed&&isLan(info)&&info.captureId&&(gesture||cancelPending&&(record?.inputSending||record?.inputQueue?.length))){
        if(record){record.inputCancellation=(record.inputCancellation||0)+1;if(record.inputQueue)record.inputQueue.length=0;}
        void Promise.resolve(call('lan-cancel-input',captureArgs(info))).catch(()=>{});
      }
      if(gesture?.frame!==null&&gesture?.frame!==undefined)root.cancelAnimationFrame(gesture.frame);
      const directCancellation=gesture||cancelPending||!view.mounted||!controlledRecord(view.id,false);
      if(record?.directQueue&&directCancellation)record.directQueue.length=0;
      if(!isLan(info)&&directCancellation&&controlledRecord(view.id,false)===record){const at=gesture?.at||record?.directTouch;if(at)queueInput(view.id,{kind:'touch',action:'cancel',...at});}
      clearTimeout(view.wheelTimer);view.wheelTimer=null;view.wheel=null;
      const input=view.node.querySelector('.port-keyboard-input');if(input)input.value='';
    }
    function wheelGesture(view,event) {
      const record=controlledRecord(view.id),at=point(view,event);if(!event.isTrusted||!record||!at||view.gesture)return;
      event.preventDefault();event.stopPropagation();
      const scale=event.deltaMode===1?16:event.deltaMode===2?Math.max(100,record.video.clientHeight):1;
      if(!isLan(record.info)) {
        const bounded=value=>Math.max(-1,Math.min(1,-value*scale/120));
        queueInput(view.id,{kind:'scroll',...at,hScroll:bounded(event.deltaX),vScroll:bounded(event.deltaY)});
        return;
      }
      const rect=record.video.getBoundingClientRect(),ratio=Math.min(rect.width/at.width,rect.height/at.height);
      const wheel=view.wheel ||= {at,captureId:record.captureId,x:0,y:0};
      wheel.x+=event.deltaX*scale/(at.width*ratio);wheel.y+=event.deltaY*scale/(at.height*ratio);clearTimeout(view.wheelTimer);
      view.wheelTimer=setTimeout(()=>{view.wheel=null;view.wheelTimer=null;if(controlledRecord(view.id)?.captureId!==wheel.captureId)return;
        const end={x:Math.max(.02,Math.min(.98,at.x-Math.max(-.65,Math.min(.65,wheel.x)))),y:Math.max(.02,Math.min(.98,at.y-Math.max(-.65,Math.min(.65,wheel.y))))};
        if(Math.hypot(end.x-at.x,end.y-at.y)<.003)return;
        if(isLan(record.info))queueInput(view.id,{kind:'gesture',points:[{x:at.x,y:at.y},end],durationMs:240,width:at.width,height:at.height});
        else {queueInput(view.id,{kind:'touch',action:'down',...at});queueInput(view.id,{kind:'touch',action:'move',...at,...end});queueInput(view.id,{kind:'touch',action:'up',...at,...end});}
      },70);
    }
    function keyboard(view,event) {
      if(!event.isTrusted||!controlledRecord(view.id))return;
      if(event.isComposing)return;
      const record=controlledRecord(view.id),lan=isLan(record.info);
      let key=({Escape:'back',Enter:'enter',Backspace:'backspace',Delete:'delete',Tab:'tab',ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'})[event.key];
      const shortcut=(event.metaKey||event.ctrlKey)&&({a:'select-all',c:'copy',x:'cut'})[event.key.toLowerCase()];
      if(shortcut&&(!lan||shortcut==='select-all'))key=shortcut;
      else if(event.metaKey||event.ctrlKey||event.altKey)return;
      if(lan&&key==='tab')return;
      if(key){event.preventDefault();event.stopPropagation();queueInput(view.id,{kind:'key',key,...(!lan?{metastate:event.shiftKey?1:0}:{})});}
    }
    function textInput(view,event) {
      if(!event.isTrusted||event.isComposing)return;const input=view.node.querySelector('.port-keyboard-input'),text=input.value;input.value='';
      if(text&&controlledRecord(view.id))queueInput(view.id,{kind:'text',text});
    }
    function pasteInput(view,event) {
      if(!event.isTrusted)return;
      const record=controlledRecord(view.id);if(!record)return;
      event.preventDefault();event.stopPropagation();
      const text=event.clipboardData?.getData('text/plain');if(!text)return;
      if(textBytes(text)>4096){inputNotice(view.id,c().inputTooLong);return;}
      if(isLan(record.info)){queueInput(view.id,{kind:'text',text});return;}
      if(!record.info.consents?.clipboard){inputNotice(view.id,c().pasteNeedsConsent);return;}
      queueInput(view.id,{kind:'paste',text});
    }

    function makePane(id) {
      if (views.has(id)) return views.get(id);
      const node = make('section', 'port-pane');
      node.dataset.portId = id;
      node.innerHTML = '<div class="port-media" tabindex="0"><div class="port-media-placeholder"><span class="port-wait-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/></svg></span><strong class="port-wait-text"></strong><p class="port-route-explanation" hidden></p><button type="button" class="port-control-connect" hidden></button><button type="button" class="port-reconnect"></button></div><textarea class="port-keyboard-input" tabindex="-1" rows="1" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea></div><div class="port-hover-controls" role="toolbar"><div class="port-phone-navigation"><span class="port-control-wrap"><button type="button" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg><span class="port-control-label"></span></button></span><span class="port-control-wrap"><button type="button" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/></svg><span class="port-control-label"></span></button></span><span class="port-control-wrap"><button type="button" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg><span class="port-control-label"></span></button></span></div><span class="port-control-wrap"><button class="port-more" type="button" aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button></span></div><div class="port-pane-menu" role="dialog" hidden><div class="port-menu-caption"><span class="port-live-dot" aria-hidden="true"></span><strong class="port-pane-name"></strong><small class="port-route-label" hidden></small><small class="port-view-only"></small></div><p class="port-route-help" hidden></p><button type="button" class="port-control-connect" hidden></button><label class="port-input-consent"><input type="checkbox"><span></span></label><p class="port-control-help"></p><button type="button" class="port-options"></button><button type="button" class="port-sidebar"></button><button type="button" class="port-hide"></button><button type="button" class="port-sleep"></button><div class="port-menu-measurements"><span class="port-pane-metrics"></span><span class="port-latency"></span></div><button type="button" class="port-disconnect"></button></div><div class="port-input-notice" role="status" aria-live="polite" hidden></div>';
      const view = {id, node, mounted: false};
      views.set(id, view);
      node.querySelector('.port-hide').onclick = () => void safe(async () => { cancelGesture(view); view.menuOpen=false; if (hide) await hide(id, 'tray'); });
      node.querySelector('.port-sidebar').onclick = () => void safe(async () => { cancelGesture(view); view.menuOpen=false; if (hide) await hide(id, 'sidebar'); });
      node.querySelector('.port-disconnect').onclick = () => void safe(() => disconnect(id));
      node.querySelector('.port-options').onclick=()=>void safe(()=>isLan(state.sessions.find(info=>info.id===id))?openControlConnection(id):open());
      for (const button of node.querySelectorAll('.port-control-connect')) button.onclick=()=>void safe(()=>openControlConnection(id));
      node.querySelector('.port-reconnect').onclick=()=>void safe(async()=>{const info=state.sessions.find(item=>item.id===id);if(phonePaused(info)){const result=await call('lan-resume',captureArgs(info));if(result?.message)inputNotice(id,result.message);}else await open();});
      node.querySelector('.port-more').onclick=()=>{view.menuOpen=!view.menuOpen;drawPane(view,state.sessions.find(item=>item.id===id));};
      node.querySelector('.port-input-consent input').onchange=event=>void safe(async()=>{const info=state.sessions.find(item=>item.id===id);if(!info)return;cancelGesture(view);await call('consent',{...captureArgs(info),name:'input',enabled:event.target.checked});await sync();});
      node.querySelector('.port-sleep').onclick=()=>void safe(async()=>{const info=state.sessions.find(item=>item.id===id);if(!info||!controlledRecord(id))return;await call('android-display',{...captureArgs(info),off:!info.screenOff});await sync();});
      [...node.querySelectorAll('.port-phone-navigation button')].forEach((button, index) => { button.onclick = () => queueInput(id, {kind: 'key', key: ['back', 'home', 'recents'][index]}); });
      const media = node.querySelector('.port-media');
      media.addEventListener('pointerdown',event=>{if(view.menuOpen){view.menuOpen=false;drawPane(view,state.sessions.find(item=>item.id===id));}beginGesture(view,event);});
      media.addEventListener('wheel',event=>wheelGesture(view,event),{passive:false});
      media.addEventListener('focus',()=>{if(controlledRecord(id))node.querySelector('.port-keyboard-input').focus({preventScroll:true});});
      const input=node.querySelector('.port-keyboard-input');input.addEventListener('keydown',event=>keyboard(view,event));input.addEventListener('input',event=>textInput(view,event));input.addEventListener('compositionend',event=>textInput(view,event));input.addEventListener('paste',event=>pasteInput(view,event));
      node.addEventListener('keydown',event=>{if(event.key==='Escape'&&view.menuOpen){event.preventDefault();event.stopPropagation();view.menuOpen=false;drawPane(view,state.sessions.find(item=>item.id===id));node.querySelector('.port-more').focus();}});
      media.addEventListener('pointermove', event => moveGesture(view, event));
      media.addEventListener('pointerup', event => endGesture(view, event, false));
      media.addEventListener('pointercancel', event => endGesture(view, event, true));
      media.addEventListener('lostpointercapture', () => cancelGesture(view));
      node.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files') && data?.get(id)?.status === 'connected') { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; node.dataset.drop = 'true'; } });
      node.addEventListener('dragleave', event => { if (!node.contains(event.relatedTarget)) delete node.dataset.drop; });
      node.addEventListener('drop', event => {
        delete node.dataset.drop;
        if (!event.dataTransfer?.files.length || !N.portDropFiles || !data) return;
        event.preventDefault(); event.stopPropagation(); const info = state.sessions.find(value => value.id === id);
        if (!info || data.get(id)?.status !== 'connected') return;
        const files = [...event.dataTransfer.files]; void safe(async () => { const source = await N.portDropFiles(files, captureArgs(info)); await offerSelected(info, source); });
      });
      parking.append(node);
      return view;
    }

    function drawPane(view,info) {
      const record=sessions.get(view.id),paused=phonePaused(info),live=record?.status==='live'&&!paused,controlled=!!controlledRecord(view.id),node=view.node;
      if(!controlled){cancelGesture(view);if(record?.inputQueue)record.inputQueue.length=0;}
      node.dataset.live=String(live);node.dataset.controlled=String(controlled);node.dataset.paused=String(paused);node.dataset.menu=String(!!view.menuOpen);node.dataset.adapter=info?.adapter||'';
      const name=isLan(info)?c().companionRoute:info?.title||info?.sourceName||c().previewPhone;
      node.setAttribute('aria-label',`${name} · ${controlled?c().interactive:c().viewOnly}`);
      node.querySelector('.port-pane-name').textContent=name;
      const route=node.querySelector('.port-route-label');route.textContent=routeLabel(info);route.hidden=isLan(info)||!route.textContent;
      for(const hint of node.querySelectorAll('.port-route-help,.port-route-explanation')){hint.hidden=!isLan(info)||controlled;hint.textContent=c().companionRouteHint;}
      for(const connect of node.querySelectorAll('.port-control-connect')){connect.hidden=!isLan(info)||controlled;connect.disabled=busy||blocked();connect.textContent=c().connectControl;controlLabel(connect,c().connectControl,c().companionRouteHint);}
      node.querySelector('.port-view-only').textContent=controlled?c().interactive:paused?c().pausedPhone:c().viewOnly;
      const hideButton=node.querySelector('.port-hide');hideButton.textContent=c().hide;controlLabel(hideButton,c().hide,c().hideHint);hideButton.disabled=!hide;
      const sidebar=node.querySelector('.port-sidebar');sidebar.textContent=c().sidebar;controlLabel(sidebar,c().sidebar,c().sidebarHint);sidebar.disabled=!hide;
      const options=node.querySelector('.port-options');options.textContent=c().tools;controlLabel(options,c().tools,c().toolsHint);
      const more=node.querySelector('.port-more');controlLabel(more,c().controlMenu);more.setAttribute('aria-expanded',String(!!view.menuOpen));
      node.querySelector('.port-pane-menu').hidden=!view.menuOpen;node.querySelector('.port-pane-menu').setAttribute('aria-label',c().controlMenu);node.querySelector('.port-hover-controls').setAttribute('aria-label',c().controlMenu);
      const media=node.querySelector('.port-media');media.setAttribute('aria-label',controlled?c().inputHint:c().viewOnly);
      if(record?.video&&record.video.parentNode!==media)media.prepend(record.video);
      record?.video.setAttribute('aria-label',controlled?c().interactive:c().viewOnly);
      if(record?.video)record.video.hidden=paused;
      node.querySelector('.port-media-placeholder').hidden=live;
      node.querySelector('.port-wait-text').textContent=paused?(info.phoneControl?.locked||info.screenState==='locked'?c().unlockPhone:info.phoneControl?.needsScreenPermission||info.screenState==='permission-required'?c().permissionPhoneScreen:info.message||c().pausedPhone):info?.status==='error'?connectionError(null,info):info?.message||(record?c().connecting:c().stopped);
      const retry=node.querySelector('.port-reconnect');retry.hidden=!!record&&!paused;retry.textContent=paused?c().resumeCompanion:c().retry;controlLabel(retry,retry.textContent,paused?c().resumeHint:c().reconnectHint);
      node.querySelector('.port-keyboard-input').setAttribute('aria-label',c().phoneInput);node.querySelector('.port-keyboard-input').disabled=!controlled;
      node.querySelector('.port-pane-metrics').textContent=formatMetrics(record);node.querySelector('.port-pane-metrics').title=c().fpsHint;
      node.querySelector('.port-latency').textContent=Number.isFinite(info?.data?.rttMs)?`${c().dataRtt}: ${info.data.rttMs} ms`:c().screenLatencyUnknown;
      const nav=node.querySelectorAll('.port-phone-navigation button');node.querySelector('.port-phone-navigation').hidden=!controlled;
      [c().back,c().home,c().recent].forEach((label,index)=>{nav[index].querySelector('.port-control-label').textContent=label;nav[index].disabled=!controlled;controlLabel(nav[index],label,controlled?label:`${label}. ${c().inputUnavailable}`);});
      const sleep=node.querySelector('.port-sleep');sleep.hidden=info?.adapter!=='android-direct';sleep.disabled=!controlled;sleep.textContent=info?.screenOff?c().screenOn:c().screenOff;controlLabel(sleep,sleep.textContent,c().screenOffHint);
      const phoneReady=isLan(info)&&info.status==='live'&&info.phoneControl?.available===true&&info.phoneControl?.consent===true&&info.phoneControl?.enabled===true&&info.phoneControl?.screenReady===true&&!info.phoneControl?.needsScreenPermission&&!paused;
      const consent=node.querySelector('.port-input-consent');consent.hidden=!phoneReady;consent.querySelector('span').textContent=c().allowInput;
      consent.querySelector('input').checked=!!info?.consents?.input;consent.querySelector('input').disabled=!phoneReady||blocked();
      const help=isLan(info)?companionHelp(info):{reason:controlled?'ready':'',text:controlled?c().inputHint:''};
      node.querySelector('.port-control-help').textContent=help.text;node.querySelector('.port-control-help').dataset.reason=help.reason;
      const end=node.querySelector('.port-disconnect');end.textContent=c().disconnect;controlLabel(end,c().disconnect);
    }

    function mount(nextBindings = []) {
      if (destroyed) return;
      bindings = nextBindings;
      const infoById = new Map(state.sessions.map(info => [info.id, info]));
      for (const view of views.values()) view.mounted = false;
      for (const {slot, item} of bindings) {
        if (!item?.portId || !slot || !infoById.has(item.portId) && !sessions.get(item.portId)) continue;
        const view = makePane(item.portId);
        view.mounted = true;
        if (view.node.parentNode !== slot) slot.append(view.node);
        const empty = slot.querySelector(':scope > .empty');
        if (empty) empty.hidden = true;
        drawPane(view, infoById.get(item.portId) || item);
      }
      for (const view of views.values()) {
        if (!view.mounted && view.node.parentNode !== parking) { cancelGesture(view); parking.append(view.node); }
        drawPane(view, infoById.get(view.id));
      }
    }

    function renderRows() {
      const list = $('.port-session-list'), wanted = new Set(state.sessions.map(info => info.id));
      for (const [id, row] of rows) if (!wanted.has(id)) { row.remove(); rows.delete(id); }
      for (const info of state.sessions) {
        let row = rows.get(info.id);
        if (!row) {
          row = make('div', 'port-session-row');
          row.innerHTML = '<span class="port-live-dot" aria-hidden="true"></span><div class="port-session-caption"><strong></strong><small></small></div><button type="button" class="port-session-show"></button><button type="button" class="port-session-end"></button>';
          row.querySelector('.port-session-show').onclick = () => void safe(async () => {
            const current = state.sessions.find(item => item.id === info.id);
            if (current?.adapter === 'android-direct' && ['error', 'stopped'].includes(current.status)) return chooseCapture('android-select', connectionOptions(current.deviceId));
            await activate(info.id); close();
          });
          row.querySelector('.port-session-end').onclick = () => void safe(() => disconnect(info.id));
          rows.set(info.id, row); list.append(row);
        }
        const record = sessions.get(info.id), live = record?.status === 'live';
        row.dataset.live = String(live);
        row.querySelector('strong').textContent = info.title || info.sourceName || c().previewPhone;
        row.querySelector('small').textContent = (info.message || (live ? c().live : record ? c().connecting : c().stopped)) + (live ? ' · ' + formatMetrics(record) : '');
        const retry = info.adapter === 'android-direct' && ['error', 'stopped'].includes(info.status);
        row.hidden = retry && devices.some(device => device.id === info.deviceId);
        row.querySelector('.port-session-show').textContent = retry ? c().openAgain : c().show;
        row.querySelector('.port-session-show').disabled = busy || blocked() || !retry && !live;
        row.querySelector('.port-session-end').textContent = c().disconnect;
      }
      $('.port-connected').hidden = ![...rows.values()].some(row => !row.hidden);
    }

    function reconcileDeviceRows(list, items, create, update) {
      const wanted = new Set(items.map(device => device.id));
      const current = new Map();
      for (const row of [...list.children]) {
        if (wanted.has(row.dataset.deviceId)) current.set(row.dataset.deviceId, row);
        else row.remove();
      }
      for (const device of items) {
        let row = current.get(device.id);
        if (!row) { row = create(device.id); row.dataset.deviceId = device.id; list.append(row); }
        update(row, device);
      }
      // A discovery response has no meaningful sort order. Retaining rows also
      // retains keyboard focus and each list's scroll position during polling.
    }
    function renderDevices() {
      const list = $('.port-devices'); list.setAttribute('aria-busy', String(devicesBusy));
      if (!directAvailable) {
        if (!list.firstElementChild) list.append(make('p', 'port-source-empty', c().directMissing));
        else list.firstElementChild.textContent = c().directMissing;
        return;
      }
      reconcileDeviceRows(list, devices, id => {
        const row = make('div', 'port-device-row'), choice = make('button', 'port-device-choice'); choice.type = 'button';
        const caption = make('span', 'port-device-caption'); caption.append(make('strong'), make('small'));
        choice.append(make('span', 'port-device-glyph', '▯'), caption, make('span', 'port-device-open'));
        choice.onclick = () => void safe(async () => {
          if (!devices.some(device => device.id === id && device.authorized) || wirelessBusy) return;
          const existing = state.sessions.find(info => info.adapter === 'android-direct' && info.deviceId === id && info.status === 'live');
          if (existing && sessions.get(existing.id)?.status === 'live') { await activate(existing.id); close(); }
          else await chooseCapture('android-select', connectionOptions(id));
        });
        const wireless = make('button', 'port-device-wireless'); wireless.type = 'button';
        wireless.onclick = () => void safe(() => connectWireless(id, false));
        row.append(choice, wireless); return row;
      }, (row, device) => {
        const choice = row.querySelector('.port-device-choice'); choice.disabled = busy || wirelessBusy || blocked() || !device.authorized;
        const transport = device.transport === 'usb' ? c().usb : ['wifi', 'wireless'].includes(device.transport) ? c().wireless : '';
        const previous = state.sessions.find(info => info.adapter === 'android-direct' && info.deviceId === device.id);
        const retry = !!lastFailure && (!lastFailure.id || lastFailure.id === previous?.id) || previous && ['error', 'stopped'].includes(previous.status);
        row.querySelector('strong').textContent = device.name || 'Android';
        row.querySelector('small').textContent = device.authorized ? [transport, c().directConnect].filter(Boolean).join(' · ') : device.state === 'unauthorized' ? c().unauthorized : c().offline;
        const openLabel = row.querySelector('.port-device-open'); openLabel.hidden = !device.authorized;
        openLabel.textContent = busy ? c().connecting : retry ? c().openAgain : c().openPhone;
        choice.setAttribute('aria-label', (retry ? c().openAgain : c().openPhone) + ' · ' + (device.name || 'Android'));
        const wireless = row.querySelector('.port-device-wireless'); wireless.hidden = !device.authorized || device.transport !== 'usb';
        wireless.disabled = busy || wirelessBusy || blocked(); wireless.title = c().wirelessHint; wireless.textContent = wirelessBusy ? c().wirelessWorking : c().wirelessSetup;
      });
      $('.port-saved').hidden = !savedDevices.length;
      reconcileDeviceRows($('.port-saved-devices'), savedDevices, id => {
        const row = make('div', 'port-saved-row'), connect = make('button', 'port-saved-connect'); connect.type = 'button';
        const label = make('span'); label.append(make('strong'), make('small')); connect.append(make('span', 'port-device-glyph', '▯'), label);
        connect.onclick = () => void safe(() => connectWireless(id, true));
        const forget = make('button', 'port-forget'); forget.type = 'button';
        forget.onclick = () => void safe(async () => {
          devicesRevision++; await call('android-forget', {deviceId: id});
          savedDevices = savedDevices.filter(device => device.id !== id); render(); await refreshDevices();
        });
        row.append(connect, forget); return row;
      }, (row, device) => {
        row.querySelector('strong').textContent = device.name || 'Android'; row.querySelector('small').textContent = c().savedConnect;
        row.querySelector('.port-saved-connect').disabled = busy || wirelessBusy || blocked();
        const forget = row.querySelector('.port-forget'); forget.disabled = busy || wirelessBusy || blocked(); forget.textContent = c().forget;
        forget.setAttribute('aria-label', c().forget + ' · ' + (device.name || 'Android'));
      });
    }
    function connectionOptions(deviceId){return{deviceId,quality:$('.port-quality').value,allowInput:$('.port-allow-input').checked,screenOff:$('.port-screen-off').checked};}
    function applyDevices(result) {
      const next = Array.isArray(result?.devices) ? result.devices : [];
      // Offer help for a newly observed authorization request; ordinary renders
      // must never close or reopen a section the user has already chosen.
      if (next.some(device => device.state === 'unauthorized' && !devices.some(previous => previous.id === device.id && previous.state === 'unauthorized'))) $('.port-usb-help').open = true;
      devices = next; savedDevices = Array.isArray(result?.savedDevices) ? result.savedDevices : [];
    }
    async function refreshDevices() {
      if (!directAvailable || devicesBusy || wirelessBusy || busy || blocked() || destroyed || !dialog.open || method !== 'android' || !windows && connectionRoute === 'app') return;
      const intent = lifecycle, revision = devicesRevision; devicesBusy = true; render();
      try {
        const result = await call('android-devices');
        if (destroyed || blocked() || !dialog.open || intent !== lifecycle || revision !== devicesRevision || !windows && connectionRoute === 'app') return;
        applyDevices(result);
      } finally { devicesBusy = false; render(); }
    }
    async function connectWireless(deviceId,saved){
      if(wirelessBusy||busy||blocked()||destroyed)return;
      if (!(saved ? savedDevices.some(device => device.id === deviceId) : devices.some(device => device.id === deviceId && device.authorized && device.transport === 'usb'))) return;
      devicesRevision++;
      const intent=lifecycle;let connected;
      wirelessBusy=true;lastFailure=null;report(c().wirelessWorking);render();
      try{
        const result=await call(saved?'android-reconnect':'android-wireless-setup',{deviceId});
        if(destroyed||blocked()||!dialog.open||intent!==lifecycle)return;
        const list=await call('android-devices');
        if(destroyed||blocked()||!dialog.open||intent!==lifecycle)return;
        applyDevices(list);
        connected=typeof result?.deviceId==='string'?result.deviceId:null;
        if(!connected||!devices.some(device=>device.id===connected&&device.authorized))throw Error(result?.message||c().noDevices);
        report(result?.message||c().wirelessReady);
      }catch(error){lastFailure={id:'',message:connectionError(error)};report(lastFailure.message);throw error;}finally{wirelessBusy=false;render();}
      if(connected&&!destroyed&&!blocked()&&dialog.open&&intent===lifecycle)await chooseCapture('android-select',connectionOptions(connected));
    }
    function renderOptions() {
      const info = activeAndroid(); $('.port-session-options').hidden = !info;
      for (const input of dialog.querySelectorAll('[data-port-consent]')) { input.checked = info?.consents?.[input.dataset.portConsent] === true; input.disabled = !info || blocked(); }
      const clipboard = !!info?.consents?.clipboard;
      for (const action of ['clipboard-to', 'clipboard-from']) $(`[data-port-action="${action}"]`).disabled = !clipboard;
      $('[data-port-action="selection-ai"]').disabled = !clipboard || !info?.consents?.input || !info?.capabilities?.ai;
      $('[data-port-action="input-text"]').disabled = !clipboard || !info?.consents?.input;
      $('.port-input-text').placeholder = c().textPlaceholder; $('.port-input-text').setAttribute('aria-label', c().textPlaceholder);
      $('.port-input-link').placeholder = c().linkPlaceholder; $('.port-input-link').setAttribute('aria-label', c().sendLink);
      renderCompanion(info); renderData(info);
    }
    function renderCompanion(info) {
      const companion = info?.companion || {}, ready = companion.status === 'ready', verify = companion.status === 'verify', waiting = companion.status === 'awaiting-phone';
      $('.port-companion-status').textContent = companion.message || (ready ? c().companionReady : waiting ? c().companionWaiting : verify ? c().companionVerify : companion.status === 'connecting' || companionBusy ? c().companionWork : '');
      $('.port-sas').hidden = !(verify || waiting) || !/^\d{6}$/.test(companion.sas || '');
      $('.port-sas-label').textContent = c().companionVerify;
      $('.port-sas-code').textContent = verify || waiting ? companion.sas || '' : '';
      $('[data-port-action="companion-approve"]').disabled = !verify || companionBusy;
      for (const action of ['companion-install', 'companion-start']) $(`[data-port-action="${action}"]`).disabled = !info || companionBusy || blocked();
      $('[data-port-action="companion-stop"]').disabled = !info || companionBusy || !['ready', 'verify', 'awaiting-phone', 'connecting'].includes(companion.status);
      for (const checkbox of dialog.querySelectorAll('[data-port-alert]')) {
        checkbox.disabled = !ready || companionBusy; checkbox.checked = info?.requestedConsents?.[checkbox.dataset.portAlert] === true;
      }
      const call = $('.port-call-status'); call.hidden = !info?.call; call.textContent = info?.call ? info.call.state === 'ringing' ? c().ringing : info.call.state === 'offhook' ? c().offhook : c().idleCall : '';
      call.dataset.ringing = String(info?.call?.state === 'ringing');
      const list = $('.port-event-list'); list.replaceChildren();
      const events = Array.isArray(info?.events) ? info.events : [];
      if (!events.length) list.append(make('p', 'port-event-empty', c().alertsEmpty));
      for (const event of events.slice(0, 30)) {
        const row = make('div', 'port-event'); row.append(make('small', '', event.app || event.package), make('strong', '', event.title), make('p', '', event.text)); list.append(row);
      }
    }
    function renderData(info) {
      const record = info && data?.get(info.id), connected = record?.status === 'connected';
      $('.port-data-status').textContent = record?.message || (connected ? `${c().dataConnected}${Number.isFinite(record.rttMs) ? ` · ${c().dataRtt}: ${record.rttMs} ms` : ''}` : record?.status === 'connecting' ? c().dataConnecting : c().dataMissing);
      $('[data-port-action="data-retry"]').disabled = !data || info?.companion?.status !== 'ready' || record?.status === 'connecting';
      const busyFile = !!record?.offer || record?.transfer && !record.transfer.finished && !record.transfer.stopped;
      for (const action of ['file-choose', 'folder-choose']) $(`[data-port-action="${action}"]`).disabled = !connected || !!busyFile;
      const box = $('.port-file-status'), state = record?.transferState, phase = state?.phase; box.hidden = !state;
      box.querySelector('strong').textContent = phase === 'complete' ? c().fileDone : phase === 'waiting-phone' ? c().fileWaiting : phase === 'offer' ? c().fileOffer : c().fileTransfer;
      box.querySelector('p').textContent = state ? `${state.fileCount || 0} ${c().files} · ${Number(state.transferred || 0).toLocaleString()} / ${Number(state.totalBytes || 0).toLocaleString()} B${state.message ? ' · ' + state.message : ''}` : '';
      const progress = box.querySelector('progress'); progress.max = Math.max(1, state?.totalBytes || 0); progress.value = phase === 'complete' ? progress.max : state?.transferred || 0;
      const names = $('.port-file-names'); names.replaceChildren(); for (const file of record?.manifest?.files?.slice(0, 20) || []) names.append(make('li', '', file.path));
      $('[data-port-action="file-accept"]').hidden = phase !== 'offer'; $('[data-port-action="file-decline"]').hidden = phase !== 'offer';
      $('[data-port-action="file-receive"]').hidden = phase !== 'receiver-approval'; $('[data-port-action="file-cancel"]').hidden = !busyFile;
      const texts = $('.port-incoming-texts'); texts.replaceChildren();
      incomingTexts = incomingTexts.filter(value => stateForText(value));
      for (const value of incomingTexts) {
        const card = make('div', 'port-text-offer'); card.append(make('strong', '', value.kind === 'url' ? c().incomingURL : c().incomingText), make('p', '', value.text.slice(0, 1000)));
        const actions = make('div', 'port-tools'), accept = make('button', '', value.kind === 'url' ? c().openLink : c().sendAI), reject = make('button', '', c().dismiss); accept.type = reject.type = 'button';
        accept.onclick = () => void safe(async () => { await data.acceptText(value); incomingTexts = incomingTexts.filter(item => item !== value); render(); });
        reject.onclick = () => { incomingTexts = incomingTexts.filter(item => item !== value); render(); };
        actions.append(accept, reject); card.append(actions); texts.append(card);
      }
    }
    function stateForText(value) { return !blocked() && state.sessions.some(info => info.id === value.id && info.captureId === value.captureId && info.companion?.status === 'ready'); }
    async function companionAction(action) {
      const info = activeAndroid(); if (!info || companionBusy) return;
      companionBusy = true; render();
      try {
        const args = captureArgs(info);
        if (action === 'companion-install') { await call(action, args); await call('companion-start', args); }
        else if (action === 'companion-approve') await call(action, {...args, sas: info.companion?.sas});
        else await call(action === 'companion-reject' ? 'companion-stop' : action, args);
        await sync();
      } finally { companionBusy = false; render(); }
    }
    async function offerSelected(info, source) {
      try { await data.offerSource(info.id, source); }
      catch (error) { await call('file-native', {...captureArgs(info), action: 'pause', payload: {sourceId: source?.sourceId}}).catch(() => {}); throw error; }
    }
    async function fileAction(action) {
      const info = activeAndroid(); if (!info || !data) return;
      if (action === 'file-choose' || action === 'folder-choose') {
        const source = await call('file-native', {...captureArgs(info), action: action === 'file-choose' ? 'choose-source' : 'choose-folder', payload: {}}); await offerSelected(info, source);
      } else if (action === 'file-accept' || action === 'file-decline') data.answerFile(info.id, action === 'file-accept');
      else if (action === 'file-receive') await data.receiveFiles(info.id);
      else if (action === 'file-cancel') await data.cancelFile(info.id);
      else if (action === 'data-retry') await data.retry(info);
    }
    async function sessionAction(action) {
      const info = activeAndroid(); if (!info) return;
      const args = captureArgs(info);
      if (action === 'clipboard-to' || action === 'clipboard-from') { await call('clipboard', {...args, direction: action === 'clipboard-to' ? 'to-phone' : 'from-phone'}); report(c().copied); }
      else if (action === 'selection-ai') await call('selection-ai', args);
      else if (action === 'input-text') {
        const input = $('.port-input-text'), text = input.value;
        if (!text) return;
        await call('android-paste', {...args, text}); if (input.value === text) input.value = '';
      }
    }

    function clearQR() {
      qrKey = '';
      const qr = $('.port-pairing .port-qr');
      for (const node of qr.querySelectorAll('canvas,img')) node.remove();
      qr.querySelector('.port-qr-placeholder').hidden = false;
    }

    function renderQR() {
      const pairing = state.pairing || {}, statusName = String(pairing.status || 'idle');
      const expires = typeof pairing.expiresAt === 'number' ? pairing.expiresAt : Date.parse(pairing.expiresAt || '');
      const expired = statusName === 'expired' || !!(pairing.qrPayload || pairing.qrDataUrl) && Number.isFinite(expires) && expires <= Date.now();
      const active = !blocked() && pairing.available !== false && !expired && ['awaiting', 'connecting'].includes(statusName);
      const payload = active && typeof pairing.qrPayload === 'string' && pairing.qrPayload.length <= 4096 ? pairing.qrPayload : '';
      const dataUrl = active && typeof pairing.qrDataUrl === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(pairing.qrDataUrl) && pairing.qrDataUrl.length < 2_000_000 ? pairing.qrDataUrl : '';
      const key = dialog.open && method === 'android' ? payload || dataUrl : '';
      if (key !== qrKey) {
        clearQR();
        if (key) {
          const qr = $('.port-pairing .port-qr');
          if (payload && root.qrcodegen?.QrCode) {
            try {
              const code = root.qrcodegen.QrCode.encodeText(payload, root.qrcodegen.QrCode.Ecc.MEDIUM), border = 4, scale = 4;
              const canvas = make('canvas');
              canvas.width = canvas.height = (code.size + border * 2) * scale;
              canvas.setAttribute('aria-hidden', 'true');
              const context = canvas.getContext('2d');
              context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = '#111';
              for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.getModule(x, y)) context.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
              qr.append(canvas); qrKey = key;
            } catch (_) { /* Never replace a failed encoder with a decorative QR. */ }
          } else if (dataUrl) {
            const image = make('img'); image.src = dataUrl; image.alt = ''; qr.append(image); qrKey = key;
          }
          qr.querySelector('.port-qr-placeholder').hidden = !!qrKey;
        }
      }
      const ready = !!qrKey;
      $('.port-pairing-hint').textContent = expired ? c().pairingExpired : statusName === 'paired' ? c().pairingPaired : ready ? c().pairingScan : active ? c().qrUnavailable : pairingBusy ? c().pairingWorking : pairing.available === false ? c().pairingUnavailableHint : c().pairingHint;
      $('.port-pairing-note').textContent = pairing.message ? String(pairing.message).slice(0, 500) : c().pairingOnly;
      const action = $('.port-pairing-action');
      action.textContent = active ? c().pairingStop : pairingBusy ? c().pairingWorking : pairing.available === false ? c().pairingUnavailable : c().pairingStart;
      action.disabled = pairingBusy || busy || blocked() || pairing.available === false;
      action.dataset.running = String(active);
    }


    function renderLan() {
      const lan = state.lan, supported = !!lan, section = $('.port-wireless');
      section.hidden = false;
      const statusName = String(lan?.status || 'idle'), expires = Number(lan?.expiresAt || 0);
      const peer = lan?.companion || {}, verify = peer.status === 'verify', waiting = peer.status === 'awaiting-phone', approved = peer.status === 'ready';
      const expired = statusName === 'expired' || expires > 0 && expires <= Date.now();
      const payload = !blocked() && dialog.open && method === 'android' && !expired && typeof lan?.qrPayload === 'string' && lan.qrPayload.length <= 4096 ? lan.qrPayload : '';
      const qr = $('.port-lan-qr');
      if (payload !== lanKey) {
        lanKey = ''; qr.querySelector('canvas')?.remove();
        if (payload && root.qrcodegen?.QrCode) {
          try {
            const code = root.qrcodegen.QrCode.encodeText(payload, root.qrcodegen.QrCode.Ecc.MEDIUM), border = 4, scale = 4;
            const canvas = make('canvas'); canvas.width = canvas.height = (code.size + border * 2) * scale; canvas.setAttribute('aria-hidden', 'true');
            const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = '#111';
            for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.getModule(x, y)) context.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
            qr.append(canvas); lanKey = payload;
          } catch (_) { /* A QR is only a rendering of the native rendezvous URL. */ }
        }
      }
      qr.querySelector('.port-lan-qr-empty').hidden = !!lanKey; qr.setAttribute('aria-label', c().lanTitle);
      const active = !!lanKey || ['awaiting', 'connecting', 'verify', 'awaiting-phone'].includes(statusName);
      const currentPhone = state.sessions.find(info => isLan(info) && info.captureId);
      const setupPhone = currentPhone || (!windows && lan?.companion?.status === 'ready' && lan.control ? {adapter:'android-lan',phoneControl:lan.control} : null);
      const paired = !!currentPhone || !windows && approved;
      section.dataset.stage = paired ? 'connected' : active ? 'invite' : 'idle';
      qr.hidden = !lanKey;
      const action = $('.port-lan-action'); action.dataset.running = String(!!(active || paired));
      action.textContent = lanBusy ? c().lanWorking : paired ? c().disconnect : active ? c().lanStop : c().lanStart;
      action.disabled = lanBusy || busy || blocked() || !supported || lan?.available === false;
      $('.port-lan-status').textContent = paired ? '' : expired ? c().lanExpired : payload && !lanKey ? c().qrUnavailable : statusName === 'error' ? lan.message || c().connectionInterrupted : lanBusy ? c().lanWorking : !supported || lan?.available === false ? c().lanUnavailable : active ? c().lanWaiting : '';
      $('.port-home-install').hidden = active || paired;
      $('.port-wireless-main').hidden = !active || paired;
      $('.port-lan-steps').hidden = !active || paired;
      $('.port-lan-limit').hidden = !active || paired;
      const live=state.sessions.some(info=>isLan(info)&&info.status==='live'&&sessions.get(info.id)?.status==='live');
      const controlled = currentPhone && !!controlledRecord(currentPhone.id, false);
      const step = controlled ? 3 : approved || currentPhone ? 2 : verify || waiting ? 1 : 0;
      const titles = [c().progressQR,c().progressCode,c().progressScreen];
      const hints = [c().progressQRHint,c().progressCodeHint,c().progressScreenHint];
      for(const [index,item] of [...dialog.querySelectorAll('[data-port-step]')].entries()){item.dataset.phase=index<step?'done':index===step?'active':'pending';item.querySelector('strong').textContent=titles[index];item.querySelector('small').textContent=hints[index];if(index===step)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');}
      $('.port-connect-progress').hidden = false;
      $('.port-progress-note').hidden = !(currentPhone || approved || verify || waiting);
      $('.port-progress-note').textContent = controlled ? c().homeReady : setupPhone ? companionHelp(setupPhone).text : approved ? (!windows ? c().permissionWaiting : c().permissionPhoneScreen) : c().lanVerify;
      const controls = $('.port-home-control'); controls.hidden = !currentPhone && !approved;
      const help = setupPhone ? companionHelp(setupPhone) : {reason: windows ? 'screen-permission' : 'waiting',text: windows ? c().permissionPhoneScreen : c().permissionWaiting};
      controls.dataset.reason = help.reason;
      $('.port-home-control-state').textContent = controlled ? c().interactive : !windows && help.reason === 'locked' ? c().unlockPhone : currentPhone && phonePaused(currentPhone) ? c().pausedPhone : live ? c().homeViewOnly : !windows && ['accessibility','phone-consent'].includes(help.reason) ? c().permissionControl : !windows && help.reason === 'waiting' ? c().permissionWaiting : c().permissionPhoneScreen;
      $('.port-home-control-hint').textContent = help.text;
      if (!windows) {
        const control = setupPhone?.phoneControl;
        $('.port-screen-status').textContent = !control ? c().permissionWaiting : control.locked ? c().unlockPhone : control.needsScreenPermission ? c().permissionPhoneScreen : control.screenReady ? c().screenStarted : c().screenNotStarted;
        $('.port-control-status').textContent = !control ? c().permissionWaiting : !control.available ? c().controlUnavailable : !control.consent ? c().controlConsentMissing : c().controlAvailable;
      }
      const enable = $('[data-port-action="home-enable"]'); enable.hidden = help.reason !== 'local-consent'; enable.disabled = lanBusy || busy || blocked();
      const resume = $('[data-port-action="home-resume"]'); resume.hidden = !currentPhone || !['locked','paused','screen-permission'].includes(help.reason); resume.disabled = lanBusy || busy || blocked();
      const sas = /^\d{6}$/.test(peer.sas || '') ? peer.sas : '';
      $('.port-lan-sas').hidden = !sas || !(verify || waiting);
      $('.port-lan-sas output').textContent = sas;
      $('.port-lan-sas-status').textContent = waiting ? c().lanPhone : peer.message || '';
      $('[data-port-action="lan-approve"]').disabled = lanBusy || !verify;
      $('[data-port-action="lan-stop"]').disabled = lanBusy;
      renderRoute();
    }
    function renderRoute() {
      if (windows) return;
      const appRoute = connectionRoute === 'app', wifiRoute = connectionRoute === 'wifi';
      dialog.dataset.connectionRoute = connectionRoute;
      $('.port-routes').setAttribute('aria-label',c().routes);
      for (const choice of dialog.querySelectorAll('[data-port-route]')) {
        const selected = choice.dataset.portRoute === connectionRoute;
        choice.setAttribute('aria-selected',String(selected)); choice.tabIndex = selected ? 0 : -1;
        choice.disabled = busy || wirelessBusy || lanBusy;
      }
      $('.port-route-hint').textContent = appRoute ? c().appHint : wifiRoute ? c().wifiHint : c().usbHint;
      $('.port-wireless').hidden = !appRoute;
      $('.port-direct-route').hidden = appRoute;
      $('.port-direct-route').setAttribute('aria-labelledby','port-route-' + connectionRoute);
      $('.port-advanced').hidden = !wifiRoute;
      $('.port-no-cable').hidden = wifiRoute;
      $('.port-no-device-help>small').hidden = wifiRoute;
      if (appRoute) return;
      const ready = devices.some(device=>device.authorized);
      const controlled = state.sessions.some(info=>info.adapter==='android-direct'&&!!controlledRecord(info.id,false));
      const step = controlled ? 3 : ready ? 2 : state.pairing?.status === 'paired' ? 2 : 0;
      const titles = wifiRoute ? [c().wifiStep,c().wifiPair,c().directStepConnect] : [c().directStepUSB,c().directStepAllow,c().directStepConnect];
      const hints = wifiRoute ? [c().wifiStepHint,c().wifiPairHint,c().chooseDeviceHint] : [c().directStepUSBHint,c().directStepAllowHint,c().chooseDeviceHint];
      for (const [index,item] of [...dialog.querySelectorAll('[data-port-step]')].entries()) {
        item.dataset.phase = index < step ? 'done' : index === step ? 'active' : 'pending';
        item.querySelector('strong').textContent = titles[index]; item.querySelector('small').textContent = hints[index];
        if (index === step) item.setAttribute('aria-current','step'); else item.removeAttribute('aria-current');
      }
      $('.port-progress-note').hidden = !controlled; $('.port-progress-note').textContent = controlled ? c().homeReady : '';
    }
    async function chooseRoute(next) {
      if (windows || !['wifi','usb','app'].includes(next) || busy || wirelessBusy || lanBusy || blocked() || destroyed) return;
      const intent = lifecycle;
      connectionRoute = next; directSetup = next !== 'app'; method = 'android'; lastFailure = null; notice = '';
      $('.port-advanced').open = next === 'wifi'; render();
      if (next !== 'wifi') await stateCommand('pairing-stop');
      if (destroyed || blocked() || !dialog.open || intent !== lifecycle || connectionRoute !== next) return;
      if (next !== 'app') { await refreshDevices(); if (next === 'wifi' && connectionRoute === next && intent === lifecycle) await checkPairing(); }
    }
    async function lanAction(action) {
      if (blocked() || lanBusy) return;
      const before = observed, intent = lifecycle;
      lanBusy = true; render();
      try {
        const response = await call(action, action === 'lan-approve' ? {sas: state.lan?.companion?.sas} : undefined);
        if (response?.sessions && observed === before) await sync(response);
        if (action === 'lan-start' && (!dialog.open || intent !== lifecycle) && !state.sessions.some(info => info.adapter === 'android-lan' && info.captureId)) await call('lan-stop');
      } finally { lanBusy = false; render(); }
    }
    async function startLanVideo(info) {
      if (lanVideoTask === info.captureId || sessions.get(info.id)?.captureId === info.captureId) return;
      const captureId = info.captureId; lanVideoTask = captureId;
      try {
        const record = await sessions.start(info);
        if (!record || destroyed || blocked() || !state.sessions.some(current => current.id === info.id && current.captureId === captureId)) { if (record && sessions.get(info.id) === record) await sessions.stop(info.id, 'cancelled'); return; }
        await call('lan-video-ready', captureArgs(info));
        if (destroyed || blocked() || sessions.get(info.id) !== record) return;
        // An explicit direct-control choice stays open if the companion resumes
        // while its phone is unlocked for USB or Wireless debugging approval.
        if (directSetup && dialog.open) return;
        await activate(info.id);
        if (dialog.open && sessions.get(info.id) === record) close();
      } catch (error) {
        if (sessions.get(info.id)?.captureId === captureId) await sessions.stop(info.id, 'capture-failed');
        if (!destroyed) report(error?.message || c().captureMissing);
      } finally { if (lanVideoTask === captureId) lanVideoTask = null; }
    }

    function render() {
      if (destroyed) return;
      for (const node of dialog.querySelectorAll('[data-port-copy]')) node.textContent = c()[node.dataset.portCopy] || '';
      $('.port-close').title = c().close; $('.port-close').setAttribute('aria-label', c().close);
      $('.port-platform').textContent = windows ? 'Windows' : 'macOS';
      $('#port-method-iphone').hidden = windows;
      $('.port-connect').setAttribute('aria-label', c().title);
      $('.port-preview').setAttribute('aria-label', c().example);
      $('.port-methods').setAttribute('aria-label', c().previewPhone);
      $('.port-pairing .port-qr').setAttribute('aria-label', c().pairingTitle);

      for (const tab of dialog.querySelectorAll('[data-port-method]')) {
        const selected = tab.dataset.portMethod === method;
        tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
      }
      $('#port-method-content').setAttribute('aria-labelledby', 'port-method-' + method);
      dialog.dataset.method = method; $('.port-iphone').hidden = method !== 'iphone';
      $('.port-pairing').hidden = method !== 'android'; $('.port-pairing-note').hidden = method !== 'android';
      $('.port-direct').hidden = method !== 'android';
      renderConnection();
      $('.port-refresh').disabled = busy || blocked();
      for (const sourceButton of dialog.querySelectorAll('.port-source-choice')) {
        sourceButton.disabled = busy || blocked();
        sourceButton.querySelector('.port-source-caption small').textContent = c().select;
      }
      for (const empty of dialog.querySelectorAll('[data-port-empty]')) empty.textContent = c()[empty.dataset.portEmpty];
      const refresh = $('[data-port-action="devices"]');
      refresh.disabled = !directAvailable || wirelessBusy || busy || blocked();
      refresh.setAttribute('aria-busy', String(devicesBusy)); refresh.title = devicesBusy ? c().finding : c().refreshDevices;
      renderQR(); renderLan(); renderDevices(); renderRows(); renderOptions();
      const live = [...sessions.records.values()].filter(record => record.status === 'live').length;
      if (button) {
        button.hidden = !state.available || !!state.private;
        button.disabled = !!state.locked;
        button.setAttribute('aria-expanded', String(dialog.open)); button.setAttribute('aria-controls', dialog.id);
        button.dataset.connected = String(live > 0);
        const label = c().port + (live ? ` · ${live} ${c().connectedCount}` : '');
        button.title = label; button.setAttribute('aria-label', label);
        const dot = button.querySelector('.port-tray-dot'); if (dot) dot.hidden = !live;
        const alerts = state.sessions.reduce((sum, info) => sum + (Number.isSafeInteger(info.notificationCount) ? info.notificationCount : 0), 0) + incomingTexts.length;
        let badge = button.querySelector('.port-tray-badge'); if (!badge) { badge = make('span', 'port-tray-badge'); badge.setAttribute('aria-hidden', 'true'); button.append(badge); }
        badge.hidden = !alerts; badge.textContent = alerts > 99 ? '99+' : String(alerts); button.dataset.alerts = String(alerts > 0);
      }
      if (!notice) $('.port-dialog-status').textContent = blocked() ? state.private || state.locked ? c().blocked : c().unavailable : devices.some(device => device.authorized) ? c().readyPhone : c().initial;
      for (const view of views.values()) drawPane(view, state.sessions.find(info => info.id === view.id));
    }

    function applyState(value) {
      if (destroyed || !value || !Array.isArray(value.sessions)) return state;
      const previousState = state;
      state = value;
      const failed = state.sessions.find(info => info.status === 'error' && (info.failure?.message || info.message) && (!selection?.info || selection.info.id === info.id));
      if (failed && (!lastFailure || lastFailure.message !== (failed.failure?.message || failed.message))) {
        lastFailure = {id: failed.id, captureId: failed.captureId, message: failed.failure?.message || failed.message}; report(lastFailure.message);
      } else if (selection?.info && !selection.cancelled && !lastFailure) {
        const selected = state.sessions.find(info => info.id === selection.info.id);
        if (selected?.status === 'connecting') report(stageText(selected));
        else if (selected && ['stopped', 'error'].includes(selected.status)) { lastFailure = {id: selected.id, message: selected.message || c().connectionInterrupted}; report(lastFailure.message); }
      }
      rtc?.reconcile(state);
      sessions.reconcile(state);
      data?.reconcile(state);
      const wanted = new Set(state.sessions.map(info => info.id));
      for (const [id, view] of views) if (!wanted.has(id) && !sessions.get(id)) { view.node.remove(); views.delete(id); }
      if (blocked()) {
        lifecycle++;
        notice = state.private || state.locked ? c().blocked : c().unavailable;
        sources = []; devices = []; savedDevices=[]; incomingTexts = []; $('.port-sources').replaceChildren(); $('.port-devices').replaceChildren(); $('.port-saved-devices').replaceChildren(); $('.port-input-text').value = ''; $('.port-input-link').value = ''; clearQR();
        if (dialog.open) dialog.close();
      }
      mount(bindings); render();
      // Home connects through its approved LAN session; no background ADB discovery.
      const pendingLan = state.sessions.find(info => info.adapter === 'android-lan' && info.captureId && info.status === 'connecting');
      if (pendingLan && !blocked()) void startLanVideo(pendingLan);
      return state;
    }

    async function sync(value) {
      if (destroyed) return state;
      if (value) { observed++; return applyState(value); }
      const before = observed;
      const response = await call('state');
      // A newer pushed state (privacy/lock included) wins over an in-flight GET.
      if (!destroyed && before === observed) { observed++; applyState(response); }
      return state;
    }

    async function stateCommand(action) {
      const before = observed;
      const response = await call(action);
      // Pairing can finish while a window is being selected. Its older IPC
      // reply must not replace a newer pushed capture or privacy generation.
      if (!destroyed && before === observed && response) await sync(response);
      return state;
    }

    async function refreshSources() {
      if (busy || blocked() || !$('.port-window-method').open) return;
      const intent = lifecycle;
      busy = true; render();
      try {
        const response = await call('sources');
        if (destroyed || blocked() || intent !== lifecycle || !dialog.open) return;
        sources = Array.isArray(response?.sources) ? response.sources : [];
        if (response?.error) report(response.message || c().captureRestart);
        const list = $('.port-sources'); list.replaceChildren();
        if (!sources.length) {
          const empty = make('p', 'port-source-empty'); empty.dataset.portEmpty = ['denied', 'restricted'].includes(response?.permission) ? 'permission' : 'empty';
          empty.textContent = c()[empty.dataset.portEmpty]; list.append(empty);
        }
        for (const source of sources) {
          const choice = make('button', 'port-source-choice'); choice.type = 'button';
          const thumbnail = make('span', 'port-source-thumbnail');
          if (typeof source.thumbnailDataUrl === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(source.thumbnailDataUrl) && source.thumbnailDataUrl.length < 2_000_000) {
            const image = make('img'); image.alt = ''; image.src = source.thumbnailDataUrl; thumbnail.append(image);
          } else thumbnail.textContent = '▱';
          const caption = make('span', 'port-source-caption'); caption.append(make('strong', '', source.name || c().source), make('small', '', c().select));
          choice.append(thumbnail, caption, make('span', 'port-source-arrow', '↗'));
          choice.onclick = () => void safe(() => chooseSource(source.id)); list.append(choice);
        }
      } catch (error) {
        if (!destroyed && intent === lifecycle && dialog.open) {
          const list = $('.port-sources'); list.replaceChildren(make('p', 'port-source-empty port-source-error', /Failed to get sources/i.test(error?.message || '') ? c().captureRestart : error?.message || c().captureRestart));
        }
      } finally { busy = false; render(); }
    }

    function chooseSource(sourceId) { return chooseCapture('select-source', {sourceId}); }

    async function chooseCapture(action, args) {
      if (busy || blocked() || destroyed) return;
      if (action === 'android-select') devicesRevision++;
      const intent = lifecycle, observation = observed;
      const attempt = {info: null, committed: false, cancelled: false, action, deadline: Date.now() + 50000, settled: false, timer: null, frameTimer: null, cancelWait: null};
      selection = attempt; lastFailure = null;
      const stopped = new Promise((resolve, reject) => {
        attempt.cancelWait = () => reject(Error(c().connectionInterrupted));
        attempt.timer = setTimeout(() => reject(Error(c().startupTimeout)), 50000);
      });
      const bounded = promise => Promise.race([promise, stopped]);
      busy = true; report(c().starting); render();
      let info;
      try {
        const request = call(action, args).then(async result => {
          const late = result?.session, captureId = result?.captureId || late?.captureId;
          if ((attempt.settled || attempt.cancelled || destroyed || intent !== lifecycle) && late?.id && captureId) {
            await call('capture-ended', {id: late.id, captureId, reason: 'cancelled'}).catch(() => {});
          }
          return result;
        });
        const result = await bounded(request);
        info = {...result?.session, captureId: result?.captureId || result?.session?.captureId};
        attempt.info = info;
        if (!info.id || !info.captureId) throw Error(c().captureMissing);
        const latest = state.sessions.find(session => session.id === info.id);
        // select-source publishes its new captureId before replying. That
        // matching push is expected; a later removal/replacement is not.
        const replaced = latest ? latest.captureId !== info.captureId : observed !== observation;
        if (destroyed || blocked() || !dialog.open || attempt.cancelled || intent !== lifecycle || replaced) { await call('capture-ended', {id: info.id, captureId: info.captureId, reason: 'cancelled'}).catch(() => {}); return; }
        if (!latest) state = {...state, sessions: [...state.sessions, info]};
        const record = await bounded(sessions.start(info));
        if (!record || sessions.get(info.id) !== record) throw Error(connectionError(null, state.sessions.find(item => item.id === info.id)));
        if (destroyed || blocked() || !dialog.open || attempt.cancelled || intent !== lifecycle) { void sessions.stop(info.id, 'cancelled').catch(() => {}); return; }
        if (info.adapter === 'android-direct') {
          await bounded(call('android-connect', captureArgs(info)));
          if (destroyed || blocked() || !dialog.open || attempt.cancelled || intent !== lifecycle) { void sessions.stop(info.id, 'cancelled').catch(() => {}); return; }
          if (sessions.get(info.id) !== record) throw Error(connectionError(null, state.sessions.find(item => item.id === info.id)));
        }
        // Canvas output can arrive before mounting. A Mac <video> needs its
        // visible grid pane for compositor frame callbacks.
        if (info.adapter === 'android-direct') await bounded(waitForPicture(record, attempt));
        await bounded(activate(info.id));
        if (info.adapter !== 'android-direct') await bounded(waitForPicture(record, attempt));
        if (sessions.get(info.id) === record) {
          if (attempt.cancelled || intent !== lifecycle || !dialog.open) void sessions.stop(info.id, 'cancelled').catch(() => {});
          else { attempt.committed = true; close(); }
        }
      } catch (error) {
        const message = connectionError(error, state.sessions.find(item => item.id === info?.id));
        if (info?.id && sessions.get(info.id)?.captureId === info.captureId) void sessions.stop(info.id, Date.now() >= attempt.deadline ? 'startup-timeout' : 'capture-failed').catch(() => {});
        if (attempt.cancelled || destroyed || intent !== lifecycle) return;
        lastFailure = {id: info?.id || '', message}; report(message);
      } finally {
        attempt.settled = true; clearTimeout(attempt.timer); clearTimeout(attempt.frameTimer); attempt.cancelWait = null;
        if (selection === attempt) selection = null; busy = false; render();
      }
    }

    async function disconnect(id) {
      const info = state.sessions.find(session => session.id === id);
      // Dispatch the explicit disconnect before waiting for old end receipts.
      // A future selection must not be cancelled by this operation resuming.
      await Promise.all([sessions.stop(id, 'user'), call('disconnect', {id, captureId: info?.captureId})]);
    }

    async function togglePairing() {
      if (busy || pairingBusy || blocked()) return;
      pairingBusy = true; render();
      try { await stateCommand($('.port-pairing-action').dataset.running === 'true' ? 'pairing-stop' : 'pairing-start'); }
      finally { pairingBusy = false; render(); }
    }

    async function checkPairing() {
      if (destroyed || blocked() || pairingBusy || method !== 'android' || !dialog.open || !$('.port-advanced').open || !windows && connectionRoute !== 'wifi') return;
      pairingBusy = true; render();
      try {
        await stateCommand('pairing-check');
      } finally { pairingBusy = false; render(); }
    }

    function chooseMethod(next) {
      if (!['android', 'iphone'].includes(next) || windows && next === 'iphone') return;
      method = next; if(method!=='android')directSetup=false; render();
      if (method === 'android') { void safe(checkPairing); void safe(refreshDevices); }
      else { void safe(() => stateCommand('pairing-stop')); if ($('.port-window-method').open) void safe(refreshSources); }
    }

    async function open() {
      if (destroyed || dialog.open || opening) return;
      method = 'android'; directSetup = !windows && connectionRoute !== 'app';
      opening = true;
      try {
        await sync();
        if (destroyed) return;
        if (blocked()) { report(state.private || state.locked ? c().blocked : c().unavailable); return; }
        notice = ''; render();
        if (show) await show(dialog); else dialog.showModal();
        if (destroyed || blocked()) { if (dialog.open) dialog.close(); return; }
        render();
        if (!windows && connectionRoute !== 'app') {
          $('.port-advanced').open = connectionRoute === 'wifi';
          void safe(refreshDevices); if (connectionRoute === 'wifi') void safe(checkPairing);
        }
        const info = activeAndroid(); if (info?.notificationCount) void safe(() => call('events-read', captureArgs(info)));
        expiryTimer = setInterval(() => { if (!destroyed && dialog.open) renderLan(); }, 1000);
      } finally { opening = false; }
    }

    function cancelSelection() {
      lifecycle++;
      if (!selection || selection.committed || selection.cancelled) return;
      selection.cancelled = true; selection.cancelWait?.();
      const info = selection.info;
      if (info?.id && sessions.get(info.id)?.captureId === info.captureId) void sessions.stop(info.id, 'cancelled');
    }
    function close() { hideTooltip(); if (dialog.open) { cancelSelection(); dialog.close(); } }
    function onClosed() {
      // A direct dialog.close() also cancels a pending picker operation. Closing
      // an already mounted stream's menu never owns that stream's lifetime.
      if (dialog.open) return;
      cancelSelection(); directSetup = false;
      clearInterval(expiryTimer); expiryTimer = null;
      clearQR(); sources = []; devices = []; savedDevices=[]; $('.port-sources').replaceChildren(); $('.port-devices').replaceChildren(); $('.port-saved-devices').replaceChildren(); $('.port-input-text').value = ''; $('.port-input-link').value = '';
      if (!destroyed) {
        void safe(() => stateCommand('pairing-stop'));
        if (state.lan && !state.sessions.some(info => info.adapter === 'android-lan' && info.captureId)) void safe(() => lanAction('lan-stop'));
        button?.focus(); render();
      }
    }
    const onButton = () => void safe(open);
    // The integrated browser delegates data-action=port through its ordinary
    // command routing. A standalone injected host may use the button directly.
    const ownsButton = !!button && button.dataset.action !== 'port';
    if (ownsButton) button.addEventListener('click', onButton);
    dialog.addEventListener('close', onClosed);
    dialog.addEventListener('click', event => {
      const action = event.target.closest?.('[data-port-action]')?.dataset.portAction;
      if (action === 'close') close();
      else if (action === 'cancel-connect') { cancelSelection(); lastFailure = null; notice = ''; render(); }
      else if (action === 'wireless-guide') void safe(async () => {
        const intent = lifecycle; if (!windows) await chooseRoute('wifi'); $('.port-advanced').open = true; await checkPairing();
        if (destroyed || blocked() || !dialog.open || intent !== lifecycle || method !== 'android') return;
        if (state.pairing?.available && !['awaiting', 'connecting'].includes(state.pairing?.status)) await togglePairing();
        if (!destroyed && dialog.open && intent === lifecycle) $('.port-wireless-guide').scrollIntoView({block: 'nearest', behavior: 'smooth'});
      });
      else if (action === 'refresh') void safe(() => Promise.all([refreshSources(), checkPairing()]));
      else if (action === 'pairing') void safe(togglePairing);
      else if (action === 'lan-start') { directSetup = false; void safe(() => lanAction($('.port-lan-action').dataset.running === 'true' ? 'lan-stop' : 'lan-start')); }
      else if (action === 'lan-approve' || action === 'lan-stop') void safe(() => lanAction(action));
      else if (action === 'home-enable' || action === 'home-resume') void safe(async () => {
        const info = state.sessions.find(value => isLan(value) && value.captureId); if (!info || blocked()) return;
        if (action === 'home-enable') {
          if (companionHelp(info).reason !== 'local-consent') return;
          await call('consent', {...captureArgs(info), name:'input', enabled:true});
        } else await call('lan-resume', captureArgs(info));
        await sync();
      });
      else if (action === 'devices') void safe(refreshDevices);
      else if (action === 'iphone-mirroring') void safe(async () => { const result = await call('iphone-mirroring'); if (result?.message) report(result.message); });
      else if (['clipboard-to', 'clipboard-from', 'selection-ai', 'input-text'].includes(action)) void safe(() => sessionAction(action));
      else if (['companion-install', 'companion-start', 'companion-stop', 'companion-approve', 'companion-reject'].includes(action)) void safe(() => companionAction(action));
      else if (['file-choose', 'folder-choose', 'file-accept', 'file-decline', 'file-receive', 'file-cancel', 'data-retry'].includes(action)) void safe(() => fileAction(action));
      const next = event.target.closest?.('[data-port-method]')?.dataset.portMethod;
      if (next) chooseMethod(next);
      const route = event.target.closest?.('[data-port-route]')?.dataset.portRoute;
      if (route) void safe(() => chooseRoute(route));
      if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close(); }
    });
    $('.port-advanced').addEventListener('toggle', () => { if ($('.port-advanced').open && dialog.open && method === 'android' && (windows || connectionRoute === 'wifi')) { void safe(checkPairing); void safe(refreshDevices); } });
    $('.port-window-method').addEventListener('toggle', () => { if ($('.port-window-method').open && dialog.open) void safe(refreshSources); });
    dialog.addEventListener('change', event => {
      if (event.target.matches?.('.port-allow-input,.port-screen-off')) renderConnection();
      const name = event.target.dataset?.portConsent, alert = event.target.dataset?.portAlert, info = activeAndroid(); if (!info) return;
      if (alert) { void safe(() => call('companion-consent', {...captureArgs(info), notifications: $('[data-port-alert="notifications"]').checked, calls: $('[data-port-alert="calls"]').checked})); return; }
      if (!name) return;
      const enabled = event.target.checked;
      void safe(async () => { await call('consent', {...captureArgs(info), name, enabled}); await sync(); });
    });
    $('.port-link-tools').addEventListener('submit', event => {
      event.preventDefault(); const info = activeAndroid(), input = $('.port-input-link'); if (!info || !input.value) return;
      void safe(() => call('phone-link', {...captureArgs(info), url: input.value}));
    });
    const onBlur = () => { for (const view of views.values()) cancelGesture(view,true); };
    const onVisibility = () => { if(doc.hidden)onBlur(); };
    doc.defaultView?.addEventListener('blur', onBlur);doc.addEventListener('visibilitychange',onVisibility);
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (event.target.matches?.('[data-port-route]') && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
        event.preventDefault(); const routes = ['wifi','usb','app'], index = routes.indexOf(connectionRoute);
        const next = event.key === 'Home' ? routes[0] : event.key === 'End' ? routes[2] : routes[(index + (event.key === 'ArrowLeft' ? 2 : 1)) % 3];
        void safe(async () => { await chooseRoute(next); $('[data-port-route="'+next+'"]').focus(); }); return;
      }
      if (event.target.matches?.('[data-port-method]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault(); chooseMethod(windows ? 'android' : event.key === 'Home' ? 'android' : event.key === 'End' ? 'iphone' : method === 'android' ? 'iphone' : 'android'); $(`[data-port-method="${method}"]`).focus();
      }
    });
    unsubscribe = N.onPort?.(value => { if (!destroyed) void sync(value); });
    void safe(() => sync());
    render();

    async function destroy() {
      if (destroyed) return;
      destroyed = true;
      lifecycle++;
      clearInterval(expiryTimer);
      if (typeof unsubscribe === 'function') unsubscribe();
      if (ownsButton) button.removeEventListener('click', onButton);
      doc.defaultView?.removeEventListener('blur', onBlur);doc.removeEventListener('visibilitychange',onVisibility);
      dialog.removeEventListener('close', onClosed);
      close();
      await sessions.destroy();
      await rtc?.destroy();
      await data?.destroy(); incomingTexts = [];
      await call('pairing-stop').catch(() => {});
      if (state.lan) await call('lan-stop').catch(() => {});
      doc.removeEventListener('pointermove', onTooltipPointer, true); doc.removeEventListener('focusin', onTooltipFocus, true);
      doc.removeEventListener('pointerdown', hideTooltip, true); doc.removeEventListener('scroll', hideTooltip, true);
      for(const view of views.values()){cancelGesture(view);clearTimeout(view.noticeTimer);}
      views.clear(); rows.clear(); dialog.remove(); parking.remove(); tooltip.remove();
    }
    return {open, close, sync, mount, destroy, disconnect, sessions};
  }
  root.createMousePortUI = createMousePortUI;
  if (typeof module === 'object' && module.exports) module.exports = {createMousePortUI};
})(globalThis);
