Done: vertical slice v0.1 (explore, berries, trust, scare, card catch via Web NFC or pretend cards, collection, save). 10 rule tests + 3 viewport scenarios green.
Next: the pen (tap a held card to bring its creature out).
Known/unverified: real NFC taps on the phone (may be blocked inside the artifact viewer; needs own site e.g. GitHub Pages); placeholder creature shapes and synth sounds.
2026-12-09: Hunter confirmed real NFC card taps catch creatures on his phone (GitHub Pages site). Added install-as-app manifest + icon.
Done v0.2: followers (max 3), pen screen (max 6, wander/visit/chase/nap, tap to pet), pretend tap in card list. 17 rule tests + 3 viewports green.
Next: real 3D creature models (Higgsfield) and recorded sounds; then item/habitat cards.
Defaults picked in v0.2: pen holds 6, 3 followers, pen props (pond, ball, flowers), bold=chase / curious+shy=visit.
Done v0.3: creatures separate from cards (save v2, v1 migrates); empty card picks up follower (touched one, else front of line) or touched pen creature; swap; unlimited pen with 14 walking + hut that rotates resters. 21 rule tests + 3 viewports green.
Defaults picked in v0.3: 14 walking at once, touch the hut to rotate, selection lasts 10 s, catching beats picking a follower up, tapping a follower on screen selects it.
Done v0.4.0 (safeguards): self-repairing saves, session-start backup copy, unreadable saves kept aside, same-card repeat guard for real NFC, on-screen error report, version on screen, chaos test, old-save fixtures, size limit, ship.sh, CLAUDE.md.
