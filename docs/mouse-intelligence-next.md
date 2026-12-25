# Mouse Intelligence — unpublished native integration

Based on published macOS 6.0.167 commit 3a99a58011ab7b5bcaaa4fe49e58d37e0ecddf50.

The built-in Mac panel uses the existing native Home grant and a private loopback
llama-server. The immutable SHA-256 checks cover upstream runtime and weight
downloads; the program never runs model inference on REG. Local UI is experimental
until real Mac tests pass. Qwen is the smaller option and NVIDIA is the larger option;
both are subject to actual available-memory and disk checks. User data is not sent
to model download endpoints. User-approved task access expires and stops on screen
lock, suspension, close, and profile changes. Mutating actions need confirmation.

Release gates: actual image/text inference on Apple Silicon; live visual/native action
verification including chat send once, notebook, captures, documents and private
windows; verified local speech runtime install, audio input, multilingual voice playback
and selectable voices. Preserve installed profile and 6.0.167 behavior; no production
version update until these have passed. The speech adapter exists but is not connected
to the panel yet; the distributed compute/reward worker is not active.

The S3 mirror script is isolated and requires explicit storage-cost approval. Existing
REG 1 TB quota is not proof of fixed-price billing; no model was uploaded by this
integration. No credentials in the application, no public bucket changes. The
client directly downloads from pinned publisher sources while the mirror is pending.
