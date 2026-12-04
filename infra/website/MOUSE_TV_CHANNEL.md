# Optional Mouse TV website channel

Mouse TV is independent of Mouse for Android phones and of the three desktop
channels. The desktop manifest's `files` array remains exactly three records;
its top-level `version` continues to describe the newest desktop version.

## Published feed contract

- Repository: `jeep-jim/OSMINOG-Releases`.
- Feed: `platforms/android/mouse-tv/latest.json`.
- Release tag: `mouse-tv-android-v{version}`.
- Asset: `Mouse-TV-{version}-Android.apk` (first planned version: `1.0.0`).
- Required identity: `schema: 1`, `platform: "android"`, `arch: "universal"`,
  `applicationId: "black.mouse.tv"`, `minSdk: 26`, positive integer `versionCode`.
- Required `signerSha256`:
  `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf`.
  This is the existing owned Android signer. TV has its own application package.
- Required transfer fields: canonical `version`, exact GitHub release-asset
  `url`, integer `size`, `digest: "sha256:<64 lowercase hex characters>"`, and
  UTC `publishedAt` matching the published release's `published_at` value.

The website resolves only the matching uploaded release asset, checks its size
and SHA256, and then verifies every downloaded byte before exposing a link.
Additional release metadata, including acceptance results, does not replace
these checks or create a claim of physical-TV verification on the landing page.

## Catalog and rendering

The private catalog optionally adds `androidTv` with the existing four fields:
`filename`, upstream `url`, `size`, and `sha256`. It never occupies the existing
`android` record. The public catalog uses the same optional key, adds
`platform: "androidTv"` and the APK's own `version`, and rewrites `url` to
`/downloads/Mouse-TV-{version}-Android.apk`.

No valid TV release means no TV card. A temporarily absent or invalid feed
retains an already verified TV release; it does not block other channels.
A failed first TV download leaves TV absent while ready channels can advance.
Downgrades and changed bytes under the same version are rejected.

The optional card says **Mouse TV** and **Android TV / Google TV · APK**.
This does not claim compatibility with every Hisense television or VIDAA.
The existing Android card uses an Android robot SVG following the site's
current-color and cutout styles in both themes. All 72 language pages retain
their existing content and downloads.

Both APKs are independently verified and hardlinked into each immutable static
release before `current` switches. The existing desktop aliases, historical
installers, checked-in migration seed, and server configuration stay intact.
