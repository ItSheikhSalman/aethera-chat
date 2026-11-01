# Developer portal examples

The complete runnable application is the existing `packages/sdk/examples/gharwork`.
Run `npm.cmd run sdk:build` then `npm.cmd run sdk:example` from the root; follow
`docs/DEVELOPER_QUICKSTART.md`. It uses local mock authentication, never production.

`client.ts` is the exact quickstart browser module. `features.ts` provides typed
media, attachment, storage and recovery recipes. `BookingChat.tsx` is a React/Next
client component using the same example backend. Supply the authenticated `/api/me`
configuration and an approved device ID after the booking is accepted. These
recipes are compiled by `npm.cmd run test:docs`; they are not new production routes.

Use `packages/isolated-interface` for the separately authenticated text UI. Its
README includes the React/Next mount example and the required backend callbacks.
Never combine plaintext callbacks from the direct recipes with that bridge.
