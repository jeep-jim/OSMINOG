"""Fixed consumers of the retained Android test-engine and evidence readers."""
from typing import NamedTuple


class Release(NamedTuple):
    number: int
    branch: str
    workflow_name: str

    @property
    def version(self):
        return f'6.0.{self.number}'

    @property
    def code(self):
        return 600 + self.number

    @property
    def workflow(self):
        return f'.github/workflows/mouse-android{self.number}-test-update.yml'

    @property
    def unsigned(self):
        return f'Mouse-Home-{self.version}-Android-unsigned.apk'

    def schema(self, kind):
        return f'mouse-home{self.number}-test-{kind}/v1'


ANDROID64 = Release(64, 'mouse/android64-simplify', 'Mouse64 interface test update source and gestures')
ANDROID65 = Release(65, 'mouse/android65-controls', 'Mouse65 controls test update source and gestures')
ANDROID66 = Release(66, 'mouse/android66-mobile', 'Mouse66 mobile test update source and gestures')
ANDROID67 = Release(67, 'mouse/android67-home', 'Mouse67 home test update source and gestures')
ANDROID68 = Release(68, 'mouse/android68-home', 'Mouse68 home test update source and gestures')


ANDROID69 = Release(69, 'mouse/android69-home', 'Mouse69 home test update source and gestures')

ANDROID70 = Release(70, 'mouse/android70-home', 'Mouse70 home test update source and gestures')

ANDROID71 = Release(71, 'mouse/android71-home', 'Mouse71 home test update source and gestures')
ANDROID72 = Release(72, 'mouse/android72-home', 'Mouse72 home test update source and gestures')
ANDROID73 = Release(73, 'mouse/android73-home', 'Mouse73 home test update source and gestures')

ANDROID74 = Release(74, 'mouse/android74-home-rebuilt', 'Mouse74 home test update source and gestures')

ANDROID198 = Release(198, 'mouse/android198-home', 'Mouse198 home test update source and gestures')

ANDROID203 = Release(203, 'mouse/android203-home', 'Mouse203 home test update source and gestures')
ANDROID204 = Release(204, 'mouse/android204-home', 'Mouse204 home test update source and gestures')
ANDROID206 = Release(206, 'mouse/android206-home', 'Mouse206 home test update source and gestures')

def owned_release(environment):
    if (environment.get('CI') == 'true' and environment.get('GITHUB_ACTIONS') == 'true'
            and environment.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG'):
        for release in (ANDROID64, ANDROID65, ANDROID66, ANDROID67, ANDROID68, ANDROID69, ANDROID70, ANDROID71, ANDROID72, ANDROID73, ANDROID74, ANDROID198, ANDROID203, ANDROID204, ANDROID206):
            if (environment.get('GITHUB_REF_NAME') == release.branch
                    and environment.get('GITHUB_WORKFLOW') == release.workflow_name):
                return release
    raise ValueError('The exact Android test workflow and its own branch are required')
