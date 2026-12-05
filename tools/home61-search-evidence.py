#!/usr/bin/env python3
"""Read source-bound Android61 search measurements, without network or a device.

Native execution/source provenance and both actual PNGs remain separate caller
gates. The synthetic unit-test illustration is deliberately not an input proof.
"""
import argparse
import json
import math
from pathlib import Path
from urllib.parse import parse_qsl, quote_plus, urlsplit


MAX_PROOF_BYTES = 512 * 1024
PROVIDERS = ('google', 'yandex', 'duckduckgo', 'bing', 'baidu', 'naver',
             'seznam', 'coccoc', 'ecosia', 'brave', 'yahoo', 'yahoo-jp')
ADAPTERS = PROVIDERS[:-1]
LABELS = dict(zip(PROVIDERS, ('Google', 'Yandex', 'DuckDuckGo', 'Bing', 'Baidu',
    'Naver', 'Seznam', 'Cốc Cốc', 'Ecosia', 'Brave Search', 'Yahoo', 'Yahoo! JAPAN')))
# Exact production routes/parameters, not URLs supplied by a result or fixture.
ROUTES = {
    'google': ('www.google.com', '/complete/search', 'q', {'client': 'firefox', 'hl': 'en'}),
    'yandex': ('suggest.yandex.ru', '/suggest-ff.cgi', 'part', {}),
    'duckduckgo': ('ac.duckduckgo.com', '/ac/', 'q', {'type': 'list'}),
    'bing': ('www.bing.com', '/osjson.aspx', 'query', {}),
    'baidu': ('www.baidu.com', '/su', 'wd', {'ie': 'utf-8', 'action': 'opensearch'}),
    'naver': ('ac.search.naver.com', '/nx/ac', 'q', {'of': 'os', 'ie': 'utf-8', 'oe': 'utf-8'}),
    'seznam': ('suggest.seznam.cz', '/fulltext_ff', 'phrase', {}),
    'coccoc': ('coccoc.com', '/composer/autocomplete', 'q', {'of': 'b'}),
    'ecosia': ('ac.ecosia.org', '/autocomplete', 'q', {'type': 'list'}),
    'brave': ('search.brave.com', '/api/suggest', 'q', {}),
    'yahoo': ('search.yahoo.com', '/sugg/os', 'command', {'output': 'fxjson', 'fr': 'opensearch'}),
}
GEOMETRY_KEYS = {'rootBounds', 'imeVisible', 'imeTop', 'density', 'fontScale', 'theme',
    'engine', 'query', 'panelBounds', 'addressBounds', 'editorBounds', 'rows',
    'aboveAddress', 'aboveIme', 'noOverflow'}
QUIET_KEYS = {'kind', 'requestCountBefore', 'requestCountAfter', 'observedMillis',
    'inputMatchesFixture', 'focused', 'privateMode', 'secure', 'suggestionsAbsent', 'passed'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def keys(value, expected, where):
    require(type(value) is dict and set(value) == set(expected), where + ': unexpected fields')


def integer(value, where, minimum=0, maximum=32768):
    require(type(value) is int and minimum <= value <= maximum, where + ': bounded integer required')
    return value


def number(value, where, minimum=.1, maximum=16):
    require(type(value) in (int, float) and math.isfinite(value) and minimum <= value <= maximum,
            where + ': finite bounded number required')
    return value


def boolean(value, where):
    require(type(value) is bool, where + ': boolean required')


def flags(value, names, where):
    require(all(value[name] is True for name in names), where + ': native assertion failed')


def rect(value, where):
    require(type(value) is list and len(value) == 4, where + ': four coordinates required')
    for coordinate in value:
        integer(coordinate, where)
    require(value[0] < value[2] and value[1] < value[3], where + ': empty or inverted bounds')
    return value


def contains(outer, inner):
    return outer[0] <= inner[0] < inner[2] <= outer[2] and outer[1] <= inner[1] < inner[3] <= outer[3]


def fixture_rows(engine, query):
    return [f'{query} {engine} alpha', f'{query} {engine} beta',
            f'{query} {engine} a longer suggestion that must stay inside the visible search panel']


def verify_picker(value, engine, query, root, where, *, focused=None):
    keys(value, ('rowBounds', 'logoBounds', 'logoTag', 'viewportBounds', 'label',
                 'queryBefore', 'queryAfter', 'focusedBefore', 'nativeClick'), where)
    row, logo, viewport = (rect(value[name], where + '.' + name) for name in ('rowBounds', 'logoBounds', 'viewportBounds'))
    require(contains(root, viewport) and contains(viewport, row) and contains(row, logo), where + ': clipped picker or logo')
    require(value['logoTag'] == 'search_icon_' + engine and value['label'] == LABELS[engine], where + ': wrong provider identity')
    require(value['queryBefore'] == value['queryAfter'] == query and value['nativeClick'] is True,
            where + ': actual picker tap must preserve the query')
    boolean(value['focusedBefore'], where + '.focusedBefore')
    if focused is not None:
        require(value['focusedBefore'] is focused, where + ': expected editor focus was lost')


def verify_geometry(value, engine, query, theme, where, *, screenshot=False):
    keys(value, GEOMETRY_KEYS | ({'screenshot'} if screenshot else set()), where)
    require((value['engine'], value['query'], value['theme']) == (engine, query, theme), where + ': wrong suggestion owner')
    flags(value, ('imeVisible', 'aboveAddress', 'aboveIme', 'noOverflow'), where)
    root, panel, address, editor = (rect(value[name], where + '.' + name) for name in
                                  ('rootBounds', 'panelBounds', 'addressBounds', 'editorBounds'))
    ime_top = integer(value['imeTop'], where + '.imeTop')
    density = number(value['density'], where + '.density')
    number(value['fontScale'], where + '.fontScale', .25, 5)
    require(contains(root, panel) and contains(root, address) and contains(address, editor), where + ': clipped native UI')
    require(root[1] < ime_top < root[3] and panel[3] <= address[1] and address[3] <= ime_top,
            where + ': suggestions/address overlap each other or the actual IME')
    rows = value['rows']
    require(type(rows) is list and len(rows) == 3, where + ': all three actual suggestion rows required')
    previous_bottom = panel[1]
    for index, (row, text) in enumerate(zip(rows, fixture_rows(engine, query))):
        tag = where + '.row' + str(index)
        keys(row, ('index', 'text', 'bounds', 'logoTag', 'logoBounds', 'textBounds', 'lineCount'), tag)
        integer(row['index'], tag + '.index', index, index)
        require(row['text'] == text and row['logoTag'] == 'search_icon_' + engine, tag + ': wrong row text/provider')
        box, logo, text_box = (rect(row[name], tag + '.' + name) for name in ('bounds', 'logoBounds', 'textBounds'))
        require(contains(panel, box) and contains(box, logo) and contains(box, text_box) and previous_bottom <= box[1],
                tag + ': complete rows/text/logos must fit without overlap')
        require(box[3] - box[1] >= 44 * density - 2, tag + ': native touch target below 44dp')
        integer(row['lineCount'], tag + '.lineCount', 1, 2)
        previous_bottom = box[3]
    return root, density, value['fontScale']


def verify_quiet(value, kind, count, where, *, old=False):
    keys(value, QUIET_KEYS | ({'oldRequestId'} if old else set()), where)
    require(value['kind'] == kind, where + ': incorrect suppression boundary')
    before = integer(value['requestCountBefore'], where + '.requestCountBefore', 0, count)
    after = integer(value['requestCountAfter'], where + '.requestCountAfter', 0, count)
    integer(value['observedMillis'], where + '.observedMillis', 800, 120000)
    require(before == after, where + ': suppressed context contacted a transport')
    flags(value, ('inputMatchesFixture', 'suggestionsAbsent', 'passed'), where)
    require(value['focused'] is (kind != 'blur') and value['privateMode'] is (kind == 'private') and
            value['secure'] is (kind == 'private'), where + ': incorrect actual focus/privacy/secure flags')
    return before


def verify_requests(value):
    require(type(value) is list and 1 <= len(value) <= 64, 'requests: bounded nonempty ledger required')
    allowed = {(engine, 'mouse61 fixture ' + engine) for engine in ADAPTERS}
    allowed.update({('google', 'mouse61 dark layout'), ('google', 'mouse61 old query'),
                    ('google', 'mouse61 new query'), ('google', 'mouse61 provider switch'),
                    ('bing', 'mouse61 provider switch'), ('bing', 'mouse61 blurred query')})
    for index, row in enumerate(value, 1):
        where = 'request' + str(index)
        keys(row, ('id', 'engine', 'query', 'url', 'held', 'cancelled', 'cancelledBeforeDelivery', 'delivered', 'returned'), where)
        integer(row['id'], where + '.id', index, index)
        require(type(row['engine']) is str and type(row['query']) is str and (row['engine'], row['query']) in allowed,
                where + ': only the source-owned public fixture queries may be recorded')
        for key in ('held', 'cancelled', 'cancelledBeforeDelivery', 'delivered', 'returned'):
            boolean(row[key], where + '.' + key)
        flags(row, ('cancelled', 'delivered', 'returned'), where)
        require(row['cancelledBeforeDelivery'] is row['held'], where + ': held/late cancellation observations disagree')
        url = row['url']
        require(type(url) is str and 1 <= len(url) <= 2048 and all(33 <= ord(char) <= 126 for char in url),
                where + ': bounded encoded request URL required')
        host, path, parameter, fixed = ROUTES[row['engine']]
        parsed = urlsplit(url)
        require(parsed.scheme == 'https' and parsed.netloc == host and parsed.path == path and not parsed.fragment and '#' not in url,
                where + ': request escaped its fixed HTTPS provider route')
        pairs = parse_qsl(parsed.query, keep_blank_values=True, strict_parsing=True, encoding='utf-8', errors='strict')
        expected = dict(fixed, **{parameter: row['query']})
        require(len(pairs) == len(expected) and len({key for key, _ in pairs}) == len(pairs) and dict(pairs) == expected,
                where + ': provider/query parameters changed or leaked extra data')
        require(set(parsed.query.split('&')) == {key + '=' + quote_plus(text, safe='') for key, text in expected.items()},
                where + ': noncanonical request encoding')
    return {row['id']: row for row in value}


def verify_search(proof):
    """Raise ValueError on invalid data; return a small review for the caller."""
    keys(proof, ('schema', 'fixture', 'actualNativeUi', 'deterministicTransport', 'liveProviderAvailabilityVerified',
        'physicalPhoneVerified', 'providers', 'adapters', 'cases', 'themes', 'dispatch', 'queryRace',
        'providerRace', 'suppression', 'restoration', 'requests', 'passed'), 'search')
    require(proof['schema'] == 'mouse-home61-search/v1', 'search: unexpected schema')
    flags(proof, ('fixture', 'actualNativeUi', 'deterministicTransport', 'passed'), 'search')
    require(proof['liveProviderAvailabilityVerified'] is False and proof['physicalPhoneVerified'] is False,
            'search: fixture cannot assert live-provider or physical-device acceptance')
    require(type(proof['providers']) is list and proof['providers'] == list(PROVIDERS) and
            type(proof['adapters']) is list and proof['adapters'] == list(ADAPTERS), 'search: exact twelve providers/eleven adapters required')
    requests = verify_requests(proof['requests'])

    def request(identity, engine, query, *, held=False):
        integer(identity, 'request reference', 1, len(requests))
        row = requests[identity]
        require((row['engine'], row['query'], row['held']) == (engine, query, held), 'request reference: mismatched provider/query/held owner')
        return row

    cases = proof['cases']
    require(type(cases) is list and len(cases) == 12, 'search: all twelve picker/provider cases required')
    layouts, case_ids = [], []
    for index, (case, engine) in enumerate(zip(cases, PROVIDERS)):
        where = 'case.' + engine
        supported = engine in ADAPTERS
        keys(case, {'engine', 'query', 'picker', 'selectedLogo', 'editor', 'adapterSupported', 'requestId',
                    'suggestions', 'noFallback', 'passed'} | (set() if supported else {'unsupported'}), where)
        query = 'mouse61 fixture ' + engine
        require(case['engine'] == engine and case['query'] == query and case['adapterSupported'] is supported,
                where + ': incorrect selected provider/query/support')
        flags(case, ('noFallback', 'passed'), where)
        keys(case['editor'], ('text', 'focused'), where + '.editor')
        require(case['editor']['text'] == query and case['editor']['focused'] is True, where + ': actual editor differs from its query')
        if supported:
            request(case['requestId'], engine, query)
            case_ids.append(case['requestId'])
            measured = verify_geometry(case['suggestions'], engine, query, 'light', where + '.suggestions')
            layouts.append(measured)
        else:
            require(case['requestId'] is None and case['suggestions'] is None, where + ': unavailable Yahoo Japan must not fall back')
        root = layouts[0][0]
        verify_picker(case['picker'], engine, '', root, where + '.picker', focused=True if index else None)
        logo = case['selectedLogo']
        keys(logo, ('tag', 'bounds', 'providerBounds'), where + '.selectedLogo')
        logo_box, owner_box = (rect(logo[key], where + '.selectedLogo.' + key) for key in ('bounds', 'providerBounds'))
        require(logo['tag'] == 'search_icon_' + engine and contains(root, owner_box) and contains(owner_box, logo_box),
                where + ': selected-provider logo is wrong or clipped')
    require(case_ids == sorted(set(case_ids)), 'search: case requests must be distinct and occur in provider order')
    unsupported_count = verify_quiet(cases[-1]['unsupported'], 'no-adapter', len(requests), 'yahoo-jp.unsupported')
    require(max(case_ids) <= unsupported_count, 'search: unavailable-provider observation precedes the supported cases')

    themes = proof['themes']
    require(type(themes) is list and len(themes) == 2, 'search: both actual theme screenshots required')
    screenshots = []
    for item, theme, query in zip(themes, ('light', 'dark'), ('mouse61 fixture google', 'mouse61 dark layout')):
        measured = verify_geometry(item, 'google', query, theme, 'theme.' + theme, screenshot=True)
        layouts.append(measured)
        name = 'home61-search-' + theme + '.png'
        require(item['screenshot'] == name, 'search: unexpected screenshot filename')
        root = measured[0]
        screenshots.append({'name': name, 'width': root[2] - root[0], 'height': root[3] - root[1]})
    require({key: value for key, value in themes[0].items() if key != 'screenshot'} == cases[0]['suggestions'],
            'search: light screenshot metadata is not its exact measured provider case')

    dispatches = proof['dispatch']
    require(type(dispatches) is list and len(dispatches) == 2, 'search: actual manual and suggestion dispatch required')
    for row, engine, query, method in zip(dispatches, ('yahoo-jp', 'google'),
            ('mouse61 fixture yahoo-jp', 'mouse61 dark layout'), ('manual', 'suggestion')):
        keys(row, ('engine', 'query', 'method', 'selectedText', 'expectedUrl', 'actualUrl', 'nativeClick', 'passed'), 'dispatch')
        selected = query if method == 'manual' else fixture_rows(engine, query)[0]
        expected_url = ('https://search.yahoo.co.jp/search?p=' + quote_plus(selected) + '&ei=UTF-8' if engine == 'yahoo-jp'
                        else 'https://www.google.com/search?q=' + quote_plus(selected))
        require((row['engine'], row['query'], row['method'], row['selectedText']) == (engine, query, method, selected),
                'dispatch: wrong provider, query or actual selection')
        require(row['expectedUrl'] == row['actualUrl'] == expected_url, 'dispatch: must match the fixed HomeUrls route')
        flags(row, ('nativeClick', 'passed'), 'dispatch')

    query_race = proof['queryRace']
    keys(query_race, ('oldRequestId', 'newRequestId', 'oldQuery', 'newQuery', 'engine', 'visible', 'passed'), 'queryRace')
    require((query_race['engine'], query_race['oldQuery'], query_race['newQuery']) ==
            ('google', 'mouse61 old query', 'mouse61 new query') and query_race['passed'] is True, 'queryRace: wrong fixture')
    request(query_race['oldRequestId'], 'google', query_race['oldQuery'], held=True)
    request(query_race['newRequestId'], 'google', query_race['newQuery'])
    require(query_race['oldRequestId'] < query_race['newRequestId'], 'queryRace: replacement must be newer')
    layouts.append(verify_geometry(query_race['visible'], 'google', query_race['newQuery'], 'dark', 'queryRace.visible'))
    dark_ids = [row['id'] for row in requests.values() if (row['engine'], row['query']) == ('google', 'mouse61 dark layout')]
    require(dark_ids and unsupported_count < min(dark_ids) <= max(dark_ids) < query_race['oldRequestId'],
            'search: dark layout lacks its own completed request in the actual sequence')

    provider_race = proof['providerRace']
    keys(provider_race, ('oldRequestId', 'newRequestId', 'oldEngine', 'newEngine', 'query', 'picker', 'visible',
                        'queryPreserved', 'passed'), 'providerRace')
    require((provider_race['oldEngine'], provider_race['newEngine'], provider_race['query']) ==
            ('google', 'bing', 'mouse61 provider switch'), 'providerRace: wrong fixture')
    flags(provider_race, ('queryPreserved', 'passed'), 'providerRace')
    request(provider_race['oldRequestId'], 'google', provider_race['query'], held=True)
    request(provider_race['newRequestId'], 'bing', provider_race['query'])
    require(query_race['newRequestId'] < provider_race['oldRequestId'] < provider_race['newRequestId'],
            'providerRace: replacement must follow the old provider and query race')
    verify_picker(provider_race['picker'], 'bing', provider_race['query'], layouts[0][0], 'providerRace.picker', focused=True)
    layouts.append(verify_geometry(provider_race['visible'], 'bing', provider_race['query'], 'dark', 'providerRace.visible'))
    require(all(item == layouts[0] for item in layouts), 'search: one owned display/density/font scale must bind every layout')

    suppression = proof['suppression']
    keys(suppression, ('empty', 'blur', 'private'), 'suppression')
    empty_count = verify_quiet(suppression['empty'], 'empty', len(requests), 'suppression.empty')
    blur_count = verify_quiet(suppression['blur'], 'blur', len(requests), 'suppression.blur', old=True)
    private_count = verify_quiet(suppression['private'], 'private', len(requests), 'suppression.private')
    blurred_id = suppression['blur']['oldRequestId']
    request(blurred_id, 'bing', 'mouse61 blurred query', held=True)
    require(provider_race['newRequestId'] <= empty_count < blurred_id <= blur_count <= private_count == len(requests),
            'suppression: quiet windows disagree with their actual request-ledger prefixes')
    held_ids = {row['id'] for row in requests.values() if row['held']}
    require(held_ids == {query_race['oldRequestId'], provider_race['oldRequestId'], blurred_id},
            'search: every held response must be one of the three actually asserted late responses')
    for row in requests.values():
        if row['query'].startswith('mouse61 fixture '):
            require(row['id'] <= unsupported_count, 'search: provider-case request outside its observed phase')
        if row['query'] == 'mouse61 blurred query':
            require(empty_count < row['id'] <= private_count, 'search: blur request outside its observed phase')

    restoration = proof['restoration']
    restoration_flags = ('profileRestored', 'persistedProfileRestored', 'themeRestored', 'languageRestored',
                         'engineRestored', 'syncEngineRestored', 'ordinaryWindowsPreserved')
    keys(restoration, (*restoration_flags, 'ordinaryWindowCountBefore', 'ordinaryWindowCountAfter'), 'restoration')
    flags(restoration, restoration_flags, 'restoration')
    before = integer(restoration['ordinaryWindowCountBefore'], 'restoration.before', 0, 1000)
    after = integer(restoration['ordinaryWindowCountAfter'], 'restoration.after', 0, 1000)
    require(before == after, 'restoration: original ordinary window count changed')
    return {'schema': 'mouse-home61-search-review/v1', 'passed': True, 'providerCount': 12, 'adapterCount': 11,
            'requestCount': len(requests), 'nativeDispatchCount': 2, 'lateResponseCount': 3,
            'liveProviderAvailabilityVerified': False, 'physicalPhoneVerified': False,
            'screenshots': screenshots}


def load_search(path):
    with Path(path).open('rb') as stream:
        raw = stream.read(MAX_PROOF_BYTES + 1)
    require(0 < len(raw) <= MAX_PROOF_BYTES, 'search: bounded nonempty evidence file required')

    def pairs(items):
        result = {}
        for key, value in items:
            require(key not in result, 'search: duplicate JSON field')
            result[key] = value
        return result

    def constant(_):
        raise ValueError('search: non-finite JSON constant')

    return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs, parse_constant=constant)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('proof', type=Path)
    args = parser.parse_args()
    print(json.dumps(verify_search(load_search(args.proof)), sort_keys=True))
