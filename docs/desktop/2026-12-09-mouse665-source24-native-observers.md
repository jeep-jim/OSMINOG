# Mac65 Source24: synchronize native observers

Parent: Source23 `67e63a3cfeb737cd70013d3ea81b7caa2be44fa5`.
Failure evidence: [Source22 run 48189419090, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48189419090).

## Observed failures

The owner scenario removed the selected native tab and destroyed its original
WebContents. All 103 remaining native identities passed, but the immediate
renderer read still contained the original 88 outside-tab cards, including the
closed ID. Native removal precedes completion of the persisted close result and
renderer reconciliation. The old count assertion therefore read an intermediate
state.

The signed-in 6.0.64-to-6.0.65 scenario completed closed keychain admission, then
its consent helper refused an Accessibility attribute read before any secure
value write or Allow action. The later startup observer captured the exact owned
fixture-keychain prompt; the process sample showed the application waiting in
Security.framework. The original receipt omitted the AX status and attribute,
so it does not establish which native read status caused that refusal. Its
initial progress timestamp records helper startup, not the failure time.

## Changes

The existing drawer-close wait now requires both native destruction and the
exact ordered surviving renderer IDs. It retains the same deadline, one native
click, every native object/URL/navigation identity check and the exact one-card
reduction assertion. It does not alter application behavior.

Initial keychain-prompt discovery can repeat a complete read-only scan only for
the typed `AXError.cannotComplete` attribute-read status. Each scan revalidates
the owned resource, keychain selection, candidate process and candidate bytes.
Other read errors and ownership/prompt refusals remain terminal. Once a prompt
is selected, revalidation, secure writing and ordinary Allow are not retried.
The original absolute 20-second deadline, native alarm and four action events
are unchanged. No ACL change or secret readback is introduced.

[Apple's attribute-read API documentation](https://developer.apple.com/documentation/applicationservices/1462085-axuielementcopyattributevalue)
defines cannotComplete as a messaging failure.

Sanitized evidence now records the actual failed AX operation, attribute,
status and timestamp, plus bounded discovery counts. The independent reader
requires the exact new schema and only permits a pre-selection cannotComplete
read in that discovery history. This handles that documented messaging failure;
it is not a claim that Source22's unrecorded status was cannotComplete.

## Validation boundary

The drawer regression reproduces the old immediate-count failure with delayed
renderer delivery and passes after the correction. Permanently stale or foreign
cards are still rejected. The complete existing room-tabs suite passed 18/18.
Consent/account evidence suites passed 36/36, and the private bridge passed
13/13. Independent review approved both changes for native validation.

Compiled Swift self-tests additionally cover recoverable reads, nonretryable
errors, changed ownership and the original deadline. Swift compilation and the
actual installed scenarios remain mandatory in the next full macOS run; they
were not executed in the Linux preparation environment. No READY pin or
publication is justified by these local results alone.
