# Frozen Android schema 1 validator

`HomeSyncSchema.kt` is the byte-exact validator from
`jeep-jim/OSMINOG@ee6a2de3dac61a6409a2b97aea9a6e386331fb60`, path
`desktop/home-android/app/src/main/java/black/mouse/home/sync/HomeSyncSchema.kt`.
Git blob SHA-1: `f409f0c59c1328a051f3e77a615676818884e31c`.

Compile `tools/SearchSyncCompatibilityTest.kt` against this file and the current
`model/SearchEngines.kt` to verify that new local search choices still produce a
search field accepted by the already deployed validator. Do not widen this
fixture when adding providers to a later protocol. The unchanged
`app/src/test/resources/desktop-sync-fixture.json` supplies the full workspace.

This test covers the pure selection policy and the real schema validator. It
does not execute Android profile persistence, Compose state, or
`HomeWorkspaceAdapter`; those paths require the Android project test/build gates.
