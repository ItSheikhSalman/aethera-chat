# GharWork data-only ICE diagnostic

On Windows under CodexSandboxOffline with Node 24.16.0 and headless Google
Chrome 156.0.8078.76, the default data-only browser suite at candidate dd74bc8
failed while waiting for a connected peer. Rebuilding the SDK did not change it.

## Verified failure mechanism

Both peers passed application authorization and device proof, joined signaling,
and negotiated the application/SCTP offer and answer. Each emitted one UDP host
candidate whose address was an mDNS `.local` name. Both candidates traversed
encrypted signaling unchanged and reached the other peer's `addIceCandidate()`;
both calls resolved. Nevertheless, Chrome exposed no resolved remote candidate
or candidate pair, ICE remained `new`, and the data channel stayed `connecting`.

A native RTCPeerConnection control, exchanging the original descriptions and
candidates directly in process memory without Muvlk signaling or the SDK, failed
the same way. This rules out a missing SDK candidate, signaling authorization or
data-channel negotiation as the cause of this observed failure.

With the existing media test's synthetic camera/microphone permissions, Chrome
emitted numeric host candidates. The unchanged SDK connected with a selected
host candidate pair. This explains why the media/attachment test passed. Vault
tests exercise local encrypted storage and do not prove ICE connectivity.

The identified limitation is mDNS host-candidate resolution in this execution
environment. These observations do not identify a particular firewall rule,
Chrome defect or Windows service as the underlying cause. A resolved
`addIceCandidate()` promise alone does not prove that an mDNS name resolved.

The data-only control still failed with GPU acceleration disabled, so the
synthetic-media harness correction below does not resolve or conceal its result.

There is no verified application defect to patch. Runtime encryption,
authorization, signaling, candidate exchange, DIRECT/STUN/TURN configuration and
RELAY_ONLY refusal are unchanged. No TURN service is fabricated or required just
to make this local host-only test appear green.

## Separate synthetic-media harness correction

Fresh media regression runs also exposed a fake-camera failure: native browser
capture outside the SDK succeeded in the first context but the second context
lost its video input and returned NotFoundError. SDK runs could instead lose the
track after capture and time out waiting for decoded video. These are separate
from the data-only mDNS failure.

The same native control with `--disable-gpu` retained both fake video inputs and
captured successfully in both contexts. The SDK media/attachment test now uses
that setting, matching the existing standard-room media harness. All eight SDK
media/attachment browser checks passed after the change, including transformed
video decoding, screen replacement, denied capture, exact PDF bytes, disconnect
and revocation. This setting affects only temporary headless test rendering;
it changes no application code, browser IP privacy flag or ICE policy.

Validation also passed 28 SDK unit tests (including four diagnostic regressions),
75 signaling/combined-runtime tests, 40 owner/security tests, 175 documentation
checks, 315 cryptographic checks, 37 TURN credential/relay/privacy assertions,
four browser vault checks, the standard encrypted room/call/file/browser suite,
production build and disabled-production HTTP checks. The default GharWork
data-only suite remains blocked on this host. Its dependent browser suites must
still pass in a working mDNS environment before release; earlier successes are
not represented as a fresh complete browser-group result.

## Reproduce without weakening the baseline

Use the repository's existing root, SDK and signaling dependencies and Google
Chrome. From the canonical root:

```powershell
npm.cmd --prefix packages/sdk ci
npm.cmd run sdk:build
npm.cmd run test:sdk:browser
npm.cmd run test:sdk:ice -- --compare-media
```

The diagnostic starts only disposable loopback example/signaling services and
temporary browser profiles. It uses empty ICE-server lists and retains the
default browser IP privacy behavior. The native control uses no SDK or signaling
to exchange ICE. The optional `--compare-media` phase grants permissions only to
a separate synthetic test context with fake devices; it never captures a real
camera or microphone and does not change the original baseline.

The output includes candidate types, address classes, application/SCTP negotiation,
signal counts, exact candidate-exchange comparisons and connection states.
It excludes raw SDP, addresses, ports, mDNS names, ICE credentials, peer IDs,
authentication grants and cookies. Sanitized evidence is written to a new
`artifacts/sdk-ice-diagnostic-*` directory. Raw candidate comparisons occur only
in memory; the diagnostic imports are outside the shipped SDK/browser bundle.

Exit codes:

- `0`: the default SDK diagnostic connected. This does not replace the full suite.
- `1`: the default SDK diagnostic failed, even if the media control passed.
- `2`: setup or diagnostics were incomplete; do not classify the environment.

`MDNS_CANDIDATE_RESOLUTION_UNAVAILABLE` requires complete unchanged candidate
exchange, matching native failure and a successful numeric-host media control.
Without the optional positive control it reports only `...SUSPECTED`. Other
failures remain `UNRESOLVED_ICE_FAILURE`. Redaction and classification have unit
tests, included in the existing `npm.cmd run test:sdk` command.

## Minimum safe corrective action

Run the same default suite from the normal, non-elevated owner session on a host
where Chrome's mDNS host candidates can resolve between the test peers. If it
still fails there, retain the sanitized diagnostic and have the host/network
administrator diagnose the mDNS path; do not guess a firewall exemption or
disable browser privacy, Windows security or the sandbox.

Do not add camera permission to the data-only suite, replace its candidates,
switch it silently to relay, increase timeouts to conceal this result, or count
the synthetic media control as a data-only pass. Real integrations should use
their explicitly authorized ICE configuration; cross-network TURN availability
still needs its own two-network verification.

Before release, require the default data-only suite and the complete GharWork
browser group to pass on that host:

```powershell
npm.cmd run test:sdk:browser
npm.cmd run test:phase4:browser
```

No main push or deployment is authorized by a diagnostic result alone. The
separate private-owner release guards, credentials, backup and pairing gates
remain in force.
