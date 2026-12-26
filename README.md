# Orb Academy (static, GitHub Pages edition)

A no-sign-up version of Orb Academy: the same 3D study game — notes, a colorful
parkour arena, orb questions and a skin shop — but with **no server, no
accounts, and no database**. Everything runs in the browser and is designed to
be hosted for free on **GitHub Pages**.

This is a separate, static sibling of the full `orb-academy` project (which
has accounts, live classmate presence and a teacher dashboard, and needs a
real server). Use whichever fits your situation; this folder is entirely
self-contained and does not depend on the other one at runtime.

## What's different from the full version

- **No login or sign-up.** Students just open the site and optionally type a
  display name.
- **No cross-device or teacher-visible progress.** Progress (orbs, scores,
  completed levels, owned skins) is saved with the browser's `localStorage`,
  on that one device/browser only. Clearing browser data, using a different
  browser, or switching devices starts fresh. There is no way for a teacher
  to see live or aggregated student progress in this version.
- **No live classmates.** Without a server there are no WebSockets, so
  students study solo; they do not see each other's avatars.
- **No admin dashboard, no password reset, no rate limiting.** None of these
  need to exist without accounts.
- **Answers are hashed, not hidden.** Grading has to happen in the browser,
  so the quiz data shipped to students must be enough to grade itself. Each
  question stores a SHA-256 hash of `level:question:correctChoice:salt`
  instead of the plain correct index, so casually reading `content.js` does
  not reveal the answer. This is **not real security** — a student who opens
  browser dev tools could hash each of the 2–3 choices themselves in seconds
  and find the match. There is no way to fully prevent this without a server
  that grades answers itself.

## Deploying to GitHub Pages

1. Create a new GitHub repository (or use an existing one).
2. Copy the contents of this folder (`index.html`, `style.css`, `app.js`,
   `game.js`, `content.js`, `terrain.json`, `vendor/`) to the repo root, or to
   a `docs/` folder if you prefer.
3. Push to GitHub.
4. In the repo's **Settings → Pages**, set the source to the branch/folder
   you used.
5. GitHub will publish it at `https://<username>.github.io/<repo-name>/`.

No build step, no server, no environment variables. It's just static files.

## Editing the study content

Don't hand-edit `content.js` — it's generated, and hand-editing it would
either break the answer hashes or require you to compute them yourself.

1. Edit `tools/content_source.py` (plain Python, plaintext correct answers —
   this file is a local editing aid and is never shipped to students).
2. Run `python tools/build_content.py` from this folder.
3. This regenerates `content.js` with fresh SHA-256 hashes.
4. Commit and push both files.

You need any Python 3 installed locally to run that one command; nothing
server-side is required to actually host or play the game.

## Local preview

Because this uses ES module `import`s, open it through a local web server
rather than a `file://` URL (`import` is blocked under `file://` in most
browsers). For example, from this folder:

```
python -m http.server 8000
```

Then open `http://127.0.0.1:8000/`.

## Teacher notes

The study notes are concise adaptations of the supplied screenshots, not
legal advice or a replacement for the source material. The source's diesel
calculation labels approximately 2,461 kg as tonnes; the level uses
approximately 2.46 tonnes CO2e instead. The source also labels N2O as NO2 in
that example. The screenshots describe historical requirements and figures;
check current regulations before using them as current legal guidance.

Because there is no teacher-visible tracking in this version, if you need to
see what a student has done, you would need to ask them to show you their
own hub screen on their device.
