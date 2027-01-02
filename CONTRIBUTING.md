# Contributing

Thanks for helping with Knubbel. [AGENTS.md](AGENTS.md) explains how the code fits together and the rules it follows, for people
and for coding agents alike.

## Branches

`main` is always working, and nobody pushes to it directly. Every change goes through a pull request:

1. Branch from the latest `main`. Name the branch `type/short-name`: `feat/sketch-lines`, `fix/edge-picking`, `docs/readme`, `chore/ci`.
2. Keep the branch small and short-lived: one change, merged within days. Rebase on `main` instead of merging `main` into your branch.
3. Run `npm run build` and `npm test` before you push, and `npm run test:e2e` after a change to the editor or interface. CI runs all
   three.
4. Open a pull request. Say what changed and why, and what you did not check.
5. It needs a green CI run. It is merged with a merge commit, so your commits stay in the history: keep them small, one change each,
   and named for what they change ("Close the list with its dropdown", not "wip").

## Screenshots

A pull request that changes how something looks shows it, each picture beside the point it belongs to. Show before and after when the
difference is easy to miss. Use an example design, never your own work or anything private.

Drag pictures into the description, or let the GitHub command line upload them. It replaces the path in the text by the uploaded
picture:

```sh
gh pr create --body-file description.md --attach "./new-dialog.png#The new dialog"
```

Pictures for a pull request do not belong in the repository. Only the README's do, and `npm run pictures` takes those again.

## Running it locally

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/thmsklg/knubbel.git
cd knubbel
npm install
npm run dev
```

Then open http://localhost:5173. Designs made there live in the browser's storage, and clearing the site's data deletes them.

| Command | What it does |
| --- | --- |
| `npm install` | Gets everything the app needs |
| `npm run dev` | The app on http://localhost:5173 |
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser tests; outside Windows first run `npx playwright install chromium` |
| `npm run build` | Checks the types and builds into `dist/` |
| `npm run pictures` | Takes the README's pictures again |
| `docker build -f docker/Dockerfile -t ghcr.io/thmsklg/knubbel .` | Builds the Docker image, which `docker compose -f docker/compose.yaml up -d` then starts |

## Commits and pull requests

- Write the title in the present tense and say what it does: "Add lines and circles to sketches".
- Explain why in the description when it is not obvious.
- Use your GitHub no-reply address for commits if you do not want your email in the public history.

## Releases

There are two kinds:

- **Preview:** every merge into `main` makes one on its own once CI has passed.
- **Stable:** what most people should use. When a preview has proved itself, open **Actions > Make stable > Run workflow**. Leave the
  version empty for the newest preview. Nothing is built again: it becomes stable as it is, with notes on everything since the last
  stable release.

Both come as files and as a Docker image, `ghcr.io/thmsklg/knubbel`: `preview` is the newest preview, `latest` the newest stable version.

The name is the date (UTC), with two digits each for month and day, and a number for that day: `v<year>.<month and day>.<number>`.
`v2027.0105.0` is the first release of 5 January 2027, and `v2026.1231.1` the second of
31 December 2026.
