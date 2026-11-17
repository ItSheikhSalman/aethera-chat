# MUVLK design direction

Product: private rooms for conversations, with a separate developer workspace.
Character: calm, precise, approachable.
World: paper and graphite, with quiet controls around real conversations.
Moments: the working room launcher and the actual account/access information.
Signature: the existing MUVLK M mark, rendered in one solid neutral color.

The owner explicitly requested a professional neutral palette without blue.
The homepage and all existing communication and developer flows stay in place.

`src/app/design-system.css` owns the light/dark palette, semantic status colors,
font families, shadows, motion and navigation height. Shared controls and product
finishing live in `src/app/design.css`. Account CSS stays scoped to `.p-scope`
and maps its `--p-*` variables to the shared tokens. Documentation and meeting
components inherit the same palette.

Light uses warm white (#fafaf9), white cards, graphite actions (#272725), and
three neutral text roles. Dark uses graphite (#191918), stepped grey surfaces,
and off-white actions (#e8e8e2). Success, warning and error colors describe state;
they are not decorative brand accents. The MUVLK mark, favicon and installable
app icons share the same geometry and graphite palette. Geist and Geist Mono
are served locally, with no external font requests.

Controls use 8px corners, cards 12-16px, 44px minimum primary action targets,
visible keyboard focus, and explicit hover states. Dense tables have their own
keyboard-accessible scroll region. Mobile layouts wrap and stack; reduced
motion disables transitions and animations. Long content and IDs may wrap or
scroll within their own controls.

Browser checks cover the homepage, public room admission, developer overview,
signup, admin/developer permissions, dialogs, docs and status in responsive
layouts and light/dark themes. Live signaling, media calls and production
Supabase require separate validation; visual checks are not transport proof.
