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
Done v0.5.0: backup code copy/restore + settings (effects, sound); feel pass: painted ground, grass/flowers/leaves in wind, rocks, shadows, sky, two-tier trees, player limbs/lean, creature blink/breathe/squash/smooth turn/pop-in, particles (dust, crumbs, confetti, sparkles), floating hearts/z/notes, shock rings, light orbs for card in/out, motes, butterflies, cloud shadows, pond ripples, chimney smoke, camera lag + punch, card pop-up, +N pops, HUD bump, screen fade, vignette, auto quality drop on slow phones. 23 rule tests + 3 viewports green.
NOT done yet in look/sound: real 3D creature models, recorded sounds + music + ambience audio (still beeps), card list/nicknames, lost-card recovery.
