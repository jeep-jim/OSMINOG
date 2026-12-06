"""Independent readers for the installed Android media contract and raw probes."""
import hashlib
import math
import re
import xml.etree.ElementTree as ET


def need(condition, message):
    if not condition:
        raise ValueError(message)


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def rectangle(value):
    return (type(value) is list and len(value) == 4 and all(type(item) is int for item in value)
            and 0 <= value[0] < value[2] and 0 <= value[1] < value[3])


def contains(outer, inner):
    return outer[0] <= inner[0] < inner[2] <= outer[2] and outer[1] <= inner[1] < inner[3] <= outer[3]


def verify_player_ui(proof, read_capture, decode_png, probe, ordered, visible, native_resumed, handoff_before):
    ui = proof.get('playerUi')
    need(type(ui) is dict and callable(read_capture) and callable(decode_png), 'Real player UI observations and original capture readers are required')
    source = ui.get('source')
    need(type(source) is dict and source.get('privateMode') is False
         and all(type(source.get(key)) is str and 1 <= len(source[key]) <= 200 for key in ('sourceId', 'windowId', 'roomId'))
         and source.get('title') == 'Mouse audio fixture' and source.get('sourceTitle') == 'Mouse media fixture'
         and source.get('sourceHost') == '127.0.0.1', 'The player must identify the actual public fixture and its owned window')
    identity = ui.get('nativeIdentity')
    need(type(identity) is dict and identity.get('mediaId') == source['sourceId']
         and identity.get('title') == identity.get('notificationTitle') == source['title']
         and identity.get('description') == source['sourceHost']
         and all(type(identity.get(key)) is str and len(identity[key]) <= 1000
                 and source['sourceHost'] in identity[key] and source['sourceTitle'] in identity[key]
                 for key in ('subtitle', 'notificationText')), 'Android media metadata and notification must identify the same actual source')
    surfaces, transport, notification = ui.get('surfaces'), ui.get('transport'), ui.get('notificationReturn')
    need(type(surfaces) is list and len(surfaces) == 2 and all(type(row) is dict for row in surfaces)
         and [row.get('name') for row in surfaces] == ['other', 'home']
         and type(transport) is dict and type(notification) is dict, 'Other-page and Home player surfaces plus real controls and notification return are required')
    rows = [(surfaces[0], 'home62-media-player-other', True), (surfaces[1], 'home62-media-player-home', True),
            (transport.get('pausedView'), 'home62-media-player-paused', False),
            (transport.get('resumedView'), 'home62-media-player-resumed', True),
            (notification, 'home62-media-source-notification', None)]
    captures, trees, images, frames = [], {}, {}, {}

    def node_bounds(node):
        match = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        value = list(map(int, match.groups())) if match else None
        need(rectangle(value), 'Actual bounded UI hierarchy geometry is required')
        return value

    def tagged(tree, name):
        found = [node for node in tree.iter('node') if node.get('resource-id', '').split('/')[-1] == name]
        need(len(found) == 1, 'One actual native player control is required: ' + name)
        return found[0]

    def text(node):
        return '\n'.join(value for child in node.iter('node') for key in ('text', 'content-desc') if (value := child.get(key)))

    def presentation(value):
        need(type(value) is dict and all(type(value.get(key)) is str for key in ('windowId', 'roomId', 'playingSourceId'))
             and type(value.get('overviewVisible')) is bool
             and all(type(value.get(key)) is int and value[key] > 0 for key in ('windowCount', 'sessionCount')),
             'Actual active window, room, source and session counts are required')
        return value

    for row, basename, playing in rows:
        need(type(row) is dict and type(row.get('capture')) is dict, 'Every player state requires its actual PNG and hierarchy')
        capture = row['capture']
        need(set(capture) == {'png', 'xml'}, 'Exact PNG and hierarchy bindings are required')
        actual = {}
        for extension in ('png', 'xml'):
            record, name = capture[extension], basename + '.' + extension
            fields = {'file', 'size', 'sha256'} | ({'width', 'height'} if extension == 'png' else set())
            limit = 16 * 1024**2 if extension == 'png' else 512 * 1024
            need(type(record) is dict and set(record) == fields and record['file'] == name
                 and type(record['size']) is int and 8 < record['size'] <= limit
                 and type(record['sha256']) is str and re.fullmatch('[0-9a-f]{64}', record['sha256']),
                 'Bounded exact player capture bytes are required')
            raw = read_capture(name)
            need(type(raw) is bytes and len(raw) == record['size'] and hashlib.sha256(raw).hexdigest() == record['sha256'],
                 'Player capture bytes differ: ' + name)
            captures.append({key: record[key] for key in ('file', 'size', 'sha256')})
            if extension == 'png':
                image = decode_png(raw)
                need(type(image) is dict and all(type(image.get(key)) is int and 1 <= image[key] <= 8192 for key in ('width', 'height'))
                     and image['width'] * image['height'] * 4 <= 64 * 1024**2 and type(image.get('data')) is bytes
                     and len(image['data']) == image['width'] * image['height'] * 4
                     and all(type(record[key]) is int and record[key] == image[key] for key in ('width', 'height')),
                     'A complete bounded player screenshot is required')
                actual['frame'] = [0, 0, image['width'], image['height']]
                images[basename] = record['sha256']
            else:
                try:
                    actual['tree'] = ET.fromstring(raw)
                except ET.ParseError as error:
                    raise ValueError('Actual player hierarchy is malformed') from error
        tree, frame = actual['tree'], actual['frame']
        trees[basename] = tree
        frames[basename] = frame
        if playing is None:
            need(not any(node.get('resource-id', '').split('/')[-1] == 'home_media_player' for node in tree.iter('node'))
                 and any(node.get('text') == 'Queue next track' and node.get('enabled') == 'true'
                         and rectangle(node_bounds(node)) and contains(frame, node_bounds(node)) for node in tree.iter('node')),
                 'Notification return must show the real source page, with its own mini-player hidden')
            continue
        need(row.get('name') == basename.rsplit('-', 1)[-1], 'Each actual player capture must identify its specific UI state')
        state = presentation(row.get('presentation'))
        need(row.get('sourceId') == state['playingSourceId'] == source['sourceId'] and row.get('playingWindowId') == source['windowId']
             and row.get('playing') is playing, 'The displayed player must remain bound to the same actual source')
        player, source_node, toggle, address = (tagged(tree, tag) for tag in ('home_media_player', 'home_media_source', 'home_media_toggle', 'home_address_bar'))
        stop = tagged(tree, 'home_media_stop')
        seek_control = tagged(tree, 'home_media_seek')
        for tag, node in (('playerBounds', player), ('sourceBounds', source_node), ('toggleBounds', toggle), ('addressBounds', address), ('seekBounds', seek_control)):
            need(rectangle(row.get(tag)) and row[tag] == node_bounds(node) and contains(frame, row[tag]), 'Reported player bounds must match the original hierarchy')
        need(contains(row['playerBounds'], row['sourceBounds']) and contains(row['playerBounds'], row['toggleBounds'])
             and contains(row['playerBounds'], node_bounds(stop)) and row['sourceBounds'][2] <= row['toggleBounds'][0]
             and row['playerBounds'][3] <= row['addressBounds'][1], 'Player controls and search must not overlap or leave the visible screen')
        need(all(node.get('clickable') == node.get('enabled') == 'true' for node in (source_node, toggle, stop)),
             'Actual enabled native player actions are required')
        need(row.get('canSeek') is True and type(row.get('durationMs')) is int and row['durationMs'] == 600000
             and seek_control.get('enabled') == 'true' and seek_control.get('class') == 'android.widget.SeekBar'
             and contains(row['playerBounds'], row['seekBounds'])
             and max(row['sourceBounds'][3], row['toggleBounds'][3], node_bounds(stop)[3]) <= row['seekBounds'][1] + 2,
             'The supported actual seek slider must remain visible below the source and playback actions')
        need(type(row.get('sourceText')) is str and len(row['sourceText']) <= 1000
             and all(value in row['sourceText'] and value in text(source_node)
                     for value in (source['title'], source['sourceHost'], source['sourceTitle'])),
             'Actual merged source action text must show track, host and source page title')
        labels = ('Pause', 'Пауза') if playing else ('Play', 'Воспроизвести')
        need(type(row.get('toggleText')) is str and any(label in row['toggleText'] and label in text(toggle) for label in labels),
             'Actual native toggle label must match its playing/paused state')
        need(state['overviewVisible'] is (row['name'] != 'other')
             and (state['windowId'] != source['windowId'] if row['name'] == 'other' else state['windowId'] == source['windowId']),
             'The player must be visible on another real page or Home, not cover its own source page')
    need(images['home62-media-player-paused'] != images['home62-media-player-resumed'], 'Actual pause and resume captures must show different control states')
    footer = surfaces[0].get('footer')
    need(type(footer) is dict and type(footer.get('swipes')) is int and 1 <= footer['swipes'] <= 6, 'A bounded native scroll must reveal the other page footer')
    native, dom_before, dom_after = footer.get('native'), footer.get('domBefore'), footer.get('domAfter')
    need(type(native) is dict and native.get('surfaceValid') is True and native.get('sessionBound') is True
         and all(rectangle(native.get(key)) for key in ('rootBounds', 'surfaceBounds', 'documentBounds', 'playerBounds', 'addressBounds'))
         and native['surfaceBounds'] == native['rootBounds'] == frames['home62-media-player-other']
         and native['playerBounds'] == surfaces[0]['playerBounds'] and native['addressBounds'] == surfaces[0]['addressBounds']
         and contains(native['surfaceBounds'], native['documentBounds'])
         and type(native.get('footerGapPx')) is int and 0 < native['footerGapPx'] <= 512
         and native['documentBounds'][3] <= native['playerBounds'][1] - native['footerGapPx'] + 2,
         'The actual clear document must end above the measured player and search')
    for dom in (dom_before, dom_after):
        need(type(dom) is dict and all(type(dom.get(key)) is int and dom[key] >= 0 for key in ('sequence', 'clicks', 'receivedAtMs'))
             and dom['sequence'] > 0 and dom['receivedAtMs'] > 0 and finite(dom.get('scrollY')) and dom['scrollY'] > 0
             and finite(dom.get('devicePixelRatio')) and 0 < dom['devicePixelRatio'] <= 8
             and type(dom.get('footer')) is list and len(dom['footer']) == 4 and all(finite(item) for item in dom['footer']),
             'The real scrolled DOM footer and click report are required')
    need(dom_after['sequence'] > dom_before['sequence'] and dom_after['receivedAtMs'] >= dom_before['receivedAtMs']
         and dom_after['clicks'] == dom_before['clicks'] + 1 and dom_after['devicePixelRatio'] == dom_before['devicePixelRatio'],
         'The native footer tap must produce one actual fresh DOM click')
    need(rectangle(footer.get('domBounds')) and rectangle(footer.get('nativeBounds'))
         and contains(native['documentBounds'], footer['domBounds']) and contains(native['documentBounds'], footer['nativeBounds']),
         'The full DOM footer and native tap target must both fit above all bottom controls')
    physical = [native['surfaceBounds'][i % 2] + value * dom_before['devicePixelRatio'] for i, value in enumerate(dom_before['footer'])]
    need(all(abs(a - b) <= 1 for a, b in zip(physical, footer['domBounds']))
         and footer['domBounds'][0] <= (footer['nativeBounds'][0] + footer['nativeBounds'][2]) / 2 <= footer['domBounds'][2]
         and footer['domBounds'][1] <= (footer['nativeBounds'][1] + footer['nativeBounds'][3]) / 2 <= footer['domBounds'][3],
         'Native footer geometry must correspond to the actual complete DOM button')
    need(any(node.get('text') == 'Media reading footer' and node.get('clickable') == node.get('enabled') == 'true'
             and node_bounds(node) == footer['nativeBounds'] for node in trees['home62-media-player-other'].iter('node')),
         'The actual tapped footer must be present in the original other-page hierarchy')

    def source_return(row, name):
        need(type(row) is dict and row.get('name') == name and row.get('sourceId') == source['sourceId']
             and row.get('targetWindowId') == source['windowId']
             and all(row.get(key) is True for key in ('sameSession', 'sourcePageVisible', 'playerHiddenOnOwnPage'))
             and type(row.get('pageLoadsBefore')) is int and row['pageLoadsBefore'] == 1
             and type(row.get('pageLoadsAfter')) is int and row['pageLoadsAfter'] == 1,
             'A source action must return to its same live page without reloading it')
        before, after = probe(row.get('before'), False), probe(row.get('after'), False)
        ordered(before, after, 1200); visible(before); visible(after)
        need(before['track'] == after['track'] == 0 and before['endedEvents'] == after['endedEvents'] == 0
             and after['timeSeconds'] - before['timeSeconds'] >= 1.2
             and before['hiddenPauseEvents'] == after['hiddenPauseEvents'], 'Opening the source must preserve actual uninterrupted audio')
        start, end = presentation(row.get('presentationBefore')), presentation(row.get('presentationAfter'))
        need(start['playingSourceId'] == end['playingSourceId'] == source['sourceId']
             and end['windowId'] == source['windowId'] and end['roomId'] == source['roomId'] and end['overviewVisible'] is False
             and start['windowCount'] == end['windowCount'] and start['sessionCount'] == end['sessionCount']
             and start['overviewVisible'] is (name in ('home', 'after-controls'))
             and (start['windowId'] != source['windowId'] if name in ('other', 'notification') else start['windowId'] == source['windowId']),
             'Source return must reveal the original window/room directly without adding sessions or opening Home')
        return before, after

    returns = ui.get('sourceReturns')
    need(type(returns) is list and len(returns) == 3, 'Other-page, Home and resumed-player source actions must all execute')
    return_probes = [source_return(row, name) for row, name in zip(returns, ('other', 'home', 'after-controls'))]
    for index, checkpoint, following in ((0, 0, 1), (1, 2, 3)):
        need(returns[index]['presentationBefore'] == surfaces[index]['presentation']
             and return_probes[index][0]['sequence'] >= proof['checkpoints'][checkpoint]['after']['sequence']
             and return_probes[index][1]['sequence'] <= proof['checkpoints'][following]['before']['sequence'],
             'Early source actions must follow their real visible player captures and precede the next retained transition')
    seek = ui.get('seek')
    need(type(seek) is dict and seek.get('method') == 'native-accessibility-set-progress/v1'
         and seek.get('control') == 'home_media_seek'
         and type(seek.get('actionId')) is int and seek['actionId'] == 16908349
         and type(seek.get('actionCount')) is int and seek['actionCount'] == 1
         and seek.get('actionAccepted') is True and seek.get('sameSession') is True
         and seek.get('sourceId') == source['sourceId'] and seek.get('windowId') == source['windowId']
         and type(seek.get('requestedPositionMs')) is int and seek['requestedPositionMs'] in (30000, 90000)
         and type(seek.get('durationMs')) is int and seek['durationMs'] == 600000,
         'One genuine supported native slider action must seek the owned source to its exact requested position')
    range_before, action_ids = seek.get('rangeBefore'), seek.get('actionIdsBefore')
    need(type(range_before) is dict and type(range_before.get('type')) is int and range_before['type'] == 1
         and all(finite(range_before.get(key)) for key in ('min', 'max', 'current'))
         and range_before['min'] == 0 and range_before['max'] == seek['durationMs']
         and 0 <= range_before['current'] <= range_before['max']
         and type(action_ids) is list and 1 <= len(action_ids) <= 64
         and all(type(value) is int and value > 0 for value in action_ids)
         and action_ids == sorted(set(action_ids)) and 16908349 in action_ids,
         'The actual accessibility node must expose the observed media range and set-progress action')
    seek_before, seek_after = probe(seek.get('before'), False), probe(seek.get('after'), False)
    ordered(seek_before, seek_after, 1); visible(seek_before); visible(seek_after)
    need(all(value['track'] == value['endedEvents'] == 0 and value['hiddenPauseEvents'] == proof['hiddenPauseBaseline']
             for value in (seek_before, seek_after))
         and seek_before['sequence'] >= proof['checkpoints'][0]['after']['sequence']
         and seek_after['sequence'] <= return_probes[0][0]['sequence'],
         'Seeking must preserve the same live first track before the real other-page source return')
    observed_before, observed_after = seek.get('observedBeforeMs'), seek.get('observedAfterMs')
    need(type(observed_before) is int and type(observed_after) is int
         and 0 < observed_after - observed_before <= 15000
         and 0 <= observed_before - seek_before['receivedAtMs'] <= 5000
         and observed_before <= seek_after['receivedAtMs'] <= observed_after
         and observed_after - seek_after['receivedAtMs'] <= 5000,
         'Actual fresh media probes must bracket the bounded native slider action')
    target_seconds = seek['requestedPositionMs'] / 1000
    elapsed_seconds = (seek_after['receivedAtMs'] - observed_before) / 1000
    normal_progress = (seek_after['receivedAtMs'] - seek_before['receivedAtMs']) / 1000
    need(target_seconds - .5 <= seek_after['timeSeconds'] <= target_seconds + elapsed_seconds + 1
         and abs((seek_after['timeSeconds'] - seek_before['timeSeconds']) - normal_progress) >= 8,
         'The actual audio clock must reach the requested seek target, beyond ordinary playback progression')
    positions = seek.get('positionObservations')
    need(type(positions) is list and len(positions) == 2,
         'Two original native range observations must show the visible seek position advancing')
    position_probes = []
    for observation in positions:
        need(type(observation) is dict and observation.get('sourceId') == source['sourceId']
             and observation.get('sameSession') is True
             and type(observation.get('observedAtMs')) is int and observation['observedAtMs'] >= observed_after
             and finite(observation.get('currentMs')) and 0 <= observation['currentMs'] <= seek['durationMs'],
             'Each native seek position must belong to the same live source after its single seek action')
        audio = probe(observation.get('probe'), False); visible(audio)
        need(audio['track'] == audio['endedEvents'] == 0
             and audio['hiddenPauseEvents'] == proof['hiddenPauseBaseline']
             and seek_after['sequence'] <= audio['sequence'] <= return_probes[0][0]['sequence']
             and seek_after['receivedAtMs'] <= audio['receivedAtMs'] <= return_probes[0][0]['receivedAtMs']
             and 0 <= observation['observedAtMs'] - audio['receivedAtMs'] <= 5000
             and abs(observation['currentMs'] - audio['timeSeconds'] * 1000) <= 1500,
             'The real native range must follow a fresh visible audio probe before returning to its source')
        position_probes.append(audio)
    ordered(position_probes[0], position_probes[1], 1000)
    position_elapsed = positions[1]['observedAtMs'] - positions[0]['observedAtMs']
    position_advance = positions[1]['currentMs'] - positions[0]['currentMs']
    audio_advance = (position_probes[1]['timeSeconds'] - position_probes[0]['timeSeconds']) * 1000
    need(1200 <= position_elapsed <= 5000 and position_advance >= 900 and audio_advance >= 1000
         and abs(position_advance - audio_advance) <= 1200,
         'The displayed seek position and real audio clock must both advance without another playback command')
    notification_before, notification_after = source_return(notification, 'notification')
    need(notification.get('method') == 'notification-content-intent-send-after-unlock/v1'
         and notification.get('systemUiTapVerified') is False
         and all(notification.get(key) is True for key in ('senderBackgroundLaunchOptIn', 'screenWasOff', 'screenOnAfterUnlock', 'sessionActivityMatched', 'ownedIntent'))
         and notification.get('nativeMediaId') == source['sourceId']
         and notification_before['sequence'] >= native_resumed['sequence']
         and notification_before['receivedAtMs'] >= native_resumed['receivedAtMs'],
         'The actual source-bound notification action must be delivered after the locked native transport gate')
    before, paused_before, paused_after, resumed = (probe(transport.get(key), paused) for key, paused in
        (('before', False), ('pauseBefore', True), ('pauseAfter', True), ('resumeAfter', False)))
    need(before['sequence'] >= notification_after['sequence'] and before['receivedAtMs'] >= notification_after['receivedAtMs']
         and type(transport.get('pauseObservationMs')) is int and transport['pauseObservationMs'] >= 2000
         and type(transport.get('androidPausedState')) is int and transport['androidPausedState'] == 2
         and type(transport.get('androidPlayingState')) is int and transport['androidPlayingState'] == 3,
         'Visible player pause/resume must follow the real notification return')
    visible(before); ordered(before, paused_before, 1)
    ordered(paused_before, paused_after, transport['pauseObservationMs'])
    need(paused_after['receivedAtMs'] - paused_before['receivedAtMs'] == transport['pauseObservationMs']
         and 0 <= paused_after['timeSeconds'] - paused_before['timeSeconds'] <= .2
         and all(row['hidden'] is True and row['hiddenPauseEvents'] > before['hiddenPauseEvents'] for row in (paused_before, paused_after)),
         'Actual visible-player Pause must stop the same clock and release the hidden page')
    ordered(paused_after, resumed, 1200); visible(resumed)
    need(resumed['timeSeconds'] - paused_after['timeSeconds'] >= 1.2 and resumed['hiddenPauseEvents'] == paused_after['hiddenPauseEvents']
         and return_probes[2][0]['sequence'] >= resumed['sequence']
         and return_probes[2][1]['sequence'] <= handoff_before['sequence']
         and handoff_before['hiddenPauseEvents'] >= resumed['hiddenPauseEvents'],
         'Visible-player Play must resume the retained source before the unchanged natural playlist handoff')
    stale = ui.get('staleSourceIntent')
    need(type(stale) is dict and stale.get('sourceId') == source['sourceId']
         and all(stale.get(key) is True for key in ('delivered', 'sessionRemainsClosed', 'notificationAbsent'))
         and type(stale.get('observationMs')) is int and 1000 <= stale['observationMs'] <= 15000
         and type(stale.get('pageLoads')) is int and stale['pageLoads'] == 1,
         'The genuine old notification action must be observed after the source session closes')
    closed_before, closed_after = presentation(stale.get('before')), presentation(stale.get('after'))
    need(closed_before == closed_after and closed_after['playingSourceId'] == '' and closed_after['windowId'] != source['windowId'],
         'A closed source action must not recreate a window, session, player or Home navigation')
    return {'inAppPlayerVerified': True, 'sourceReturnVerified': True, 'notificationSourceReturnVerified': True,
            'staleSourceIntentRefused': True, 'playerFooterClearanceVerified': True,
            'inAppSeekVerified': True, 'playerCaptures': captures}


def verify_media(proof, read_capture, decode_png):
    """Require real media-clock progression, including the locked-screen probe."""
    need(type(proof) is dict and proof.get('schema') == 'mouse-home62-media-playback/v1'
         and proof.get('physicalPhoneVerified') is False
         and all(proof.get(key) is True for key in ('passed', 'actualGecko', 'actualHtmlAudioElement', 'localHttpFixture')),
         'Actual Gecko local-audio fixture and explicit physical-phone limit are required')
    baseline = proof.get('hiddenPauseBaseline')
    need(proof.get('visibilityPolicy') == 'pause-on-hidden/v1'
         and type(baseline) is int and baseline >= 0
         and type(proof.get('fixtureLoadId')) is str and 16 <= len(proof['fixtureLoadId']) <= 128,
         'The actual fixture must pause on real hidden visibility events and report its initial counter')

    def probe(value, paused):
        need(type(value) is dict and type(value.get('sequence')) is int and value['sequence'] > 0
             and finite(value.get('timeSeconds')) and value['timeSeconds'] >= 0
             and finite(value.get('durationSeconds')) and value['durationSeconds'] >= 600
             and value['timeSeconds'] <= value['durationSeconds']
             and value.get('loadId') == proof['fixtureLoadId']
             and value.get('paused') is paused
             and type(value.get('track')) is int and value['track'] in (0, 1)
             and type(value.get('endedEvents')) is int and value['endedEvents'] >= 0
             and type(value.get('hidden')) is bool
             and value.get('visibilityState') == ('hidden' if value['hidden'] else 'visible')
             and type(value.get('hiddenPauseEvents')) is int and value['hiddenPauseEvents'] >= baseline
             and type(value.get('receivedAtMs')) is int and value['receivedAtMs'] > 0,
             'A complete actually received media-clock probe is required')
        return value

    def ordered(before, after, minimum_ms):
        need(after['sequence'] > before['sequence']
             and after['receivedAtMs'] - before['receivedAtMs'] >= minimum_ms
             and after['hiddenPauseEvents'] >= before['hiddenPauseEvents'],
             'Fresh media probes must cover the complete observation interval')

    def visible(value):
        need(value['hidden'] is False and value['visibilityState'] == 'visible',
             'Actual playing media must retain page visibility without JS property overrides')

    checkpoints = proof.get('checkpoints')
    need(type(checkpoints) is list and len(checkpoints) == 5
         and all(type(row) is dict for row in checkpoints)
         and [row.get('name') for row in checkpoints] == ['window', 'room', 'overview', 'background', 'locked'],
         'Window/room switching, overview, background and locked-screen checkpoints are all required')
    for row in checkpoints:
        before, after = probe(row.get('before'), False), probe(row.get('after'), False)
        ordered(before, after, 1200)
        visible(before); visible(after)
        need(before['hiddenPauseEvents'] == after['hiddenPauseEvents'] == baseline,
             'Playing transitions must never trigger the fixture hidden-page pause policy')
        need(after['timeSeconds'] - before['timeSeconds'] >= 1.2
             and row.get('sameSession') is True and row.get('foregroundService') is True,
             'The same foreground-protected Gecko media must actually advance: ' + row['name'])
    sustained = proof.get('longLockedPlayback')
    need(type(sustained) is dict and type(sustained.get('minimumDurationMs')) is int
         and sustained.get('passed') is True
         and sustained['minimumDurationMs'] == 360000
         and type(sustained.get('observationMs')) is int and sustained['observationMs'] >= 360000
         and sustained.get('emulatedBatteryUnplugged') is True
         and sustained.get('forcedDoze') is False and sustained.get('remoteStreamingVerified') is False,
         'Locked playback must be observed for at least six actual minutes')
    samples = sustained.get('samples')
    need(type(samples) is list and 12 <= len(samples) <= 64,
         'Bounded recurring actual observations must cover the locked playback interval')
    previous = None
    first_probe = last_probe = None
    for row in samples:
        need(type(row) is dict and type(row.get('observedAtMs')) is int and row['observedAtMs'] > 0
             and all(row.get(key) is True for key in ('sameSession', 'screenOff', 'foregroundService', 'cpuWakeLockHeld', 'batteryPowered'))
             and row.get('interactive') is False
             and all(type(row.get(key)) is bool for key in ('deviceIdleMode', 'batteryOptimizationExempt'))
             and type(row.get('androidPlaybackState')) is int and row['androidPlaybackState'] == 3,
             'Every locked observation must retain the same live session, foreground playback and actual CPU wake lock')
        current = probe(row.get('probe'), False)
        visible(current)
        need(current['track'] == 0 and current['endedEvents'] == 0
             and current['hiddenPauseEvents'] == baseline
             and 0 <= row['observedAtMs'] - current['receivedAtMs'] <= 5000,
             'Every locked observation must contain a fresh uninterrupted first-track media probe')
        if previous is None:
            first_probe = current
            locked = checkpoints[-1]['after']
            need(current['sequence'] >= locked['sequence'] and current['receivedAtMs'] >= locked['receivedAtMs']
                 and current['timeSeconds'] >= locked['timeSeconds'],
                 'Sustained observation must follow the actual locked transition')
        else:
            elapsed = row['observedAtMs'] - previous['observedAtMs']
            ordered(last_probe, current, 1)
            advance = current['timeSeconds'] - last_probe['timeSeconds']
            need(0 < elapsed <= 35000 and current['durationSeconds'] == first_probe['durationSeconds']
                 and .9 * elapsed / 1000 <= advance <= 1.1 * elapsed / 1000 + 2,
                 'Locked samples must regularly observe real-time audio advancement without stalls, reloads or seeks')
        previous, last_probe = row, current
    observation_ms = samples[-1]['observedAtMs'] - samples[0]['observedAtMs']
    need(observation_ms == sustained['observationMs']
         and last_probe['timeSeconds'] - first_probe['timeSeconds'] >= .9 * observation_ms / 1000,
         'The complete locked wall-clock span and actual media clock must exceed the five-minute report')
    focus = proof.get('audioFocus')
    focus_values = {'requestedGain': 2, 'requestResult': 1, 'abandonResult': 1,
                    'androidPausedState': 2, 'androidPlayingState': 3}
    need(type(focus) is dict and focus.get('screenOff') is True
         and all(type(focus.get(key)) is int and focus[key] == value for key, value in focus_values.items())
         and type(focus.get('pauseObservationMs')) is int and focus['pauseObservationMs'] >= 2000,
         'A real granted then abandoned transient AudioManager request and native playback states are required')
    focus_before = probe(focus.get('before'), False)
    need(focus_before['sequence'] >= last_probe['sequence'] and focus_before['receivedAtMs'] >= last_probe['receivedAtMs']
         and focus_before['timeSeconds'] >= last_probe['timeSeconds'],
         'Audio-focus interruption must follow the completed sustained playback interval')
    focus_pause_before, focus_pause_after = (probe(focus.get(key), True) for key in ('pauseBefore', 'pauseAfter'))
    focus_resumed = probe(focus.get('resumeAfter'), False)
    for value in (focus_before, focus_pause_before, focus_pause_after, focus_resumed):
        visible(value)
        need(value['hiddenPauseEvents'] == baseline,
             'Transient Android focus loss must not trigger the page hidden-pause policy')
    ordered(focus_before, focus_pause_before, 1)
    ordered(focus_pause_before, focus_pause_after, focus['pauseObservationMs'])
    need(focus_pause_after['receivedAtMs'] - focus_pause_before['receivedAtMs'] == focus['pauseObservationMs']
         and 0 <= focus_pause_after['timeSeconds'] - focus_pause_before['timeSeconds'] <= .2,
         'Transient focus pause must actually stop the media clock for the complete observed interval')
    ordered(focus_pause_after, focus_resumed, 1200)
    need(focus_resumed['timeSeconds'] - focus_pause_after['timeSeconds'] >= 1.2,
         'Restored Android audio focus must resume the actual retained media clock')
    transport = proof.get('nativeTransport')
    need(type(transport) is dict and transport.get('androidPaused') is True and transport.get('androidPlaying') is True
         and type(transport.get('pauseObservationMs')) is int and transport['pauseObservationMs'] >= 2000,
         'Actual Android pause and resume controls are required')
    paused_before, paused_after = (probe(transport.get(key), True) for key in ('pauseBefore', 'pauseAfter'))
    ordered(paused_before, paused_after, transport['pauseObservationMs'])
    need(0 <= paused_after['timeSeconds'] - paused_before['timeSeconds'] <= .2,
         'User pause must keep the actual media clock paused')
    need(all(value['hidden'] is True and value['visibilityState'] == 'hidden'
             and value['hiddenPauseEvents'] > baseline for value in (paused_before, paused_after)),
         'Native user pause must restore real hidden state and exercise the fixture hidden-event policy')
    resume_before, resume_after = probe(transport.get('resumeBefore'), True), probe(transport.get('resumeAfter'), False)
    ordered(resume_before, resume_after, 1200)
    need(resume_before['hidden'] is True and resume_before['hiddenPauseEvents'] >= paused_after['hiddenPauseEvents'],
         'Native resume must begin from a genuinely hidden paused page')
    visible(resume_after)
    need(resume_after['hiddenPauseEvents'] == paused_after['hiddenPauseEvents'],
         'Explicit native resume must retain visibility without another hidden-page pause')
    need(resume_after['timeSeconds'] - resume_before['timeSeconds'] >= 1.2,
         'Native resume must advance the actual same media')
    need(all(proof.get(key) is True for key in ('privateMetadataRedacted', 'privateClosedCleanup', 'closedSessionReleased')),
         'Private metadata and closed-session cleanup must be verified')
    handoff = proof.get('playlistHandoff')
    need(type(handoff) is dict and all(handoff.get(key) is True for key in ('sameSession', 'foregroundService', 'screenOff')),
         'The same playing session must survive a natural locked-screen playlist handoff')
    before, after = probe(handoff.get('before'), False), probe(handoff.get('after'), False)
    ordered(before, after, 1)
    visible(before); visible(after)
    need(before['hiddenPauseEvents'] >= resume_after['hiddenPauseEvents'],
         'The natural playlist handoff must retain the observed real visibility event history')
    need(before['track'] == before['endedEvents'] == 0 and before['timeSeconds'] >= before['durationSeconds'] - 4
         and after['track'] == 1 and after['endedEvents'] >= 1 and after['timeSeconds'] >= 1.5,
         'Actual ended-event and next-track clock progression must be observed without subtracting different tracks')
    player = verify_player_ui(proof, read_capture, decode_png, probe, ordered, visible, resume_after, before)
    return {'schema': 'mouse-home62-media-playback-review/v1', 'passed': True,
            'localHttpFixture': True, 'physicalPhoneVerified': False, 'checkpoints': 5,
            'nativePauseResumeVerified': True, 'playlistHandoffVerified': True,
            'pageVisibilityPolicyVerified': True, 'transientFocusInterruptionVerified': True,
            'longLockedPlaybackVerified': True, 'lockedPlaybackObservationMs': observation_ms, **player}


def verify_manifest(report):
    """Read direct compiled manifest entries; metadata cannot supply permissions."""
    need(isinstance(report, str) and 0 < len(report.encode()) <= 512 * 1024,
         'Actual bounded APK manifest is required for background media')
    namespace = 'http://schemas.android.com/apk/res/android'
    need(re.findall(r'(?m)^\s*N:\s+android=(\S+)(?:\s+\(line=\d+\))?\s*$', report) == [namespace],
         'One official Android namespace is required')
    nodes, stack = [], []
    for line in report.splitlines():
        match = re.match(r'^(\s*)E:\s+(\S+)', line)
        if match:
            indent = len(match[1])
            while stack and indent <= stack[-1]['indent']:
                stack.pop()
            node = {'kind': match[2], 'indent': indent,
                    'parent': stack[-1] if stack else None, 'attributes': []}
            nodes.append(node)
            stack.append(node)
        elif stack and len(line) - len(line.lstrip()) == stack[-1]['indent'] + 2 and line.lstrip().startswith('A:'):
            stack[-1]['attributes'].append(line)
    manifests = [node for node in nodes if node['kind'] == 'manifest']
    need(len(manifests) == 1 and manifests[0]['parent'] is None, 'One root manifest is required')
    manifest = manifests[0]
    applications = [node for node in nodes if node['kind'] == 'application']
    need(len(applications) == 1 and applications[0]['parent'] is manifest,
         'One direct application is required')
    application = applications[0]
    prefix = r'(?:android|http://schemas\.android\.com/apk/res/android)'

    def attributes(node, name):
        pattern = r'^\s*A:\s+' + prefix + ':' + name + r'(?:\([^)]*\))?=(.*)$'
        return [match[1] for line in node['attributes'] if (match := re.match(pattern, line))]

    def named(node):
        values = attributes(node, 'name')
        need(len(values) == 1, 'Exactly one direct Android name is required')
        match = re.fullmatch(r'"([^"\r\n]+)"(?:\s+\(Raw: "\1"\))?\s*', values[0])
        need(match is not None, 'A compiled Android name must be unambiguous')
        return match[1]

    permissions = [named(node) for node in nodes if node['kind'] == 'uses-permission' and node['parent'] is manifest]
    for permission in ('FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK'):
        need(permissions.count('android.permission.' + permission) == 1,
             'One explicit media permission is required: ' + permission)
    services = [node for node in nodes if node['kind'] == 'service' and
                named(node) in ('.media.MediaPlaybackService', 'black.mouse.home.media.MediaPlaybackService')]
    need(len(services) == 1 and services[0]['parent'] is application,
         'One direct MediaPlaybackService is required')
    service = services[0]
    exported = attributes(service, 'exported')
    need(len(exported) == 1 and re.fullmatch(r'\s*(?:\(type 0x12\)\s*)?(?:0x0+|false)\s*', exported[0]),
         'MediaPlaybackService must explicitly be non-exported')
    types = attributes(service, 'foregroundServiceType')
    need(len(types) == 1 and re.fullmatch(r'\s*(?:\(type 0x11\)\s*)?(?:0x0*2|2)\s*', types[0]),
         'MediaPlaybackService must declare only mediaPlayback')
    for node in nodes:
        if node['kind'] != 'intent-filter':
            continue
        parent = node['parent']
        while parent is not None and parent is not service:
            parent = parent['parent']
        need(parent is not service, 'Media service must not expose an intent filter')
    return {'mediaServiceDeclared': True, 'mediaServiceExported': False, 'mediaPlaybackType': True}
