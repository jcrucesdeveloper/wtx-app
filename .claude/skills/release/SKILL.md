---
name: release
description: Bump the WTX version — set the new version in package.json and iOS, write changelog/X.Y.Z.txt from the commits since the last tag, copy it to src/changelog.txt, write the store release notes release-notes/X.Y.Z.txt (en-US, es-419, es-ES), commit and tag vX.Y.Z on dev, then push only the tag. Never pushes a branch, never touches main, never builds. Use when the user says "release", "bump the version", "new version", "ship vX.Y.Z" or "tag a version".
---

# Release WTX

Six steps on `dev`: bump → changelog → copy into the app → store release
notes → commit and tag → push the tag.
The argument is the new version (`1.2.0`) or `major` / `minor` / `patch`.
Without one, propose it from the commits (new features → minor, only fixes →
patch) and confirm with the user.

Never push a branch (`dev` or `main`), never merge into or switch to `main`,
never build the app (the user does all of that). The only push is the tag in
step 6, so other computers see which versions are taken.

## 0. Check first — stop and say why if any fail

- On `dev`, and `git status --short` shows no tracked changes.
- The tag `vX.Y.Z` doesn't exist yet, here or on another computer: run
  `git fetch --tags origin`, then `git tag -l vX.Y.Z` must print nothing.
  If it's taken, propose the next free patch version.

## 1. Bump the version

- `package.json`: `"version": "X.Y.Z"`. Android reads it from there.
- `ios/App/App.xcodeproj/project.pbxproj`: `MARKETING_VERSION = X.Y.Z;` and
  `CURRENT_PROJECT_VERSION` + 1 (both Debug and Release).

Edit only those lines.

## 2. Write changelog/X.Y.Z.txt

From `git log <last tag>..HEAD --no-merges --format="%h %s"`. Plain text,
English:

```
YYYY-MM-DD
- First change
- Second change
```

Line 1 is today's date. Every other line is `- ` and one change, on a single line.
Features first, fixes last (start them with `Fixed: `). Write for users: what each
change does for them, several commits merged into one line where they're one
feature. Leave out chores, tests, refactors, docs and anything users won't notice.

## 3. Copy it into the app

```sh
cp changelog/X.Y.Z.txt src/changelog.txt
```

`src/changelog.txt` is the only changelog the app ships (Configuration → version).

## 4. Write release-notes/X.Y.Z.txt

The "What's new" text the user pastes into the store for this version: the
changelog lines without the date, in the store's language tags.

```
<en-US>
- First change
- Second change
</en-US>
<es-419>
- Primer cambio
- Segundo cambio
</es-419>
<es-ES>
- Primer cambio
- Segundo cambio
</es-ES>
```

The Spanish is the same text in both blocks. Use the app's own Spanish names
for screens and buttons (from `src/locales/es.json`, e.g. "Ajustes",
"Historial"). Each block's text must stay under 500 characters: shorten the
lines if it doesn't.

## 5. Commit and tag

```sh
git add package.json ios/App/App.xcodeproj/project.pbxproj changelog/X.Y.Z.txt src/changelog.txt release-notes/X.Y.Z.txt
git commit -m "Release vX.Y.Z"      # plus the session's Co-Authored-By line
git tag -a vX.Y.Z -m "WTX vX.Y.Z"
```

## 6. Push the tag

```sh
git push origin vX.Y.Z
```

Only the tag ref: no branch moves, so nothing deploys. If the push fails, say so
and leave the local tag.

Then report: the version, the tag (and that it was pushed), the changelog lines, and the path of the release notes file.
