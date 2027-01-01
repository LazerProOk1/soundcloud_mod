# Documents

What holds everywhere, from commands to commits, is in the [root rules](../AGENTS.md). Docs here may stay in Russian.

| File | What it is for |
| --- | --- |
| [README.md](../README.md), [README.ru.md](../README.ru.md) | One page in two languages; change both together. Banner, buttons and chart are drawn from [banner.html](banner.html) and [readme-art.html](readme-art.html). |
| [CHANGELOG.md](../CHANGELOG.md), [CHANGELOG.ru.md](../CHANGELOG.ru.md) | What users get in the next release. Every user-visible change adds a line to both, under "Unreleased" and "Не выпущено". |
| `releases/vX.Y.Z.md` | Notes of a release: in Russian, then all of it in English inside `<details open><summary><b>In English</b></summary>`. The update window shows the part in the language of the app (`desktop/src/lib/release-notes.ts`). |
| [features.md](features.md) | Everything a listener can see or use today, by version, with the file to start from. Read it before proposing or building a feature: it may be there already. A pull request that adds, changes or removes one changes its line. |
| [core.md](core.md) | How the player moves to Rust in 3.0: modules, border with the window, order of the steps. |
| [duplicates.md](duplicates.md) | The same thing written in several places: what differs, what goes wrong, in what order to merge it. |
| [plan.md](plan.md), [ideas.md](ideas.md) | The public plan and ideas, see below. |
| [macos.md](macos.md) | Building and running on macOS. |
| [global-playback-shortcuts.md](global-playback-shortcuts.md) | How a listener sets up the shortcuts that work over other programs; both READMEs link to it. |
| [licenses.md](licenses.md) | Every library with the text of its license. Made by `node scripts/licenses.mjs`; run it after adding or updating a dependency. Code, fonts and models taken from elsewhere are in [NOTICE.md](../NOTICE.md). |
| [research/](research/take-report.md) | Code, libraries and APIs of other projects that may be reused, with files and licenses. Check the license again at the source revision before copying. |

`licenses.md` and `research/` are long, up to a hundred thousand tokens a file: search inside one file, never print it whole.

## Plan and ideas

Both files are public and in Russian. They tell what is not done yet, so anything finished is deleted, never ticked and kept.

- **The plan** is ordered by release, and every item has a place in it: a release, "Вне выпусков" or "Решает владелец". Work of
  more than a day that nobody has agreed on is an idea, not an item of the plan.
- **An item of the plan** is one `- [ ]` of two to four lines: what the listener gets in bold, what is wrong now or what to do,
  the file, the sample code with a link and its license if there is one, and the size: `Малый`, `Средний` or `Большой`.
- **An idea** has a number and the same fields as its neighbours: «Что даёт», «Где видел», «Как сделать здесь», «Образец»,
  «Объём», «Риск». Add it to the table at the top too. One line is enough in "Небольшое". Numbers are never changed or given
  again, reports refer to them.
- **Done:** the pull request that finishes an item deletes it from both files, in the same commit as the line in the
  changelogs. An idea that is taken into a release stays in `ideas.md` with the release in the table until it ships.
- **Before adding,** search both files and "Не делаем", and check in [features.md](features.md) and in the code that the app
  does not have it already. Extend the item that is there instead of writing a second one. Say what was not checked.
- Long findings go to `research/`, copies of the same code to `duplicates.md`; the plan only links to them. No private notes,
  no dates that were not agreed on. Update the date at the top.

## Releases

- Merge `dev` into `main` with a merge commit (never squash, or the next `dev` → `main` diff repeats old changes), tag `main`,
  then fast-forward `dev`. The whole order is at the end of the [plan](plan.md#порядок-каждого-выпуска).
- A release is an annotated tag `vX.Y.Z` whose message is the release intro in Markdown; create it with
  `git tag -a vX.Y.Z --cleanup=verbatim -F notes.md`, or git strips every `#` heading line.
