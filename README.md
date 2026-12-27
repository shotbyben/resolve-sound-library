# Sound Library for DaVinci Resolve

Search, audition and place your own sound effects without leaving Resolve.

- Point it at a folder of WAV files. Subfolders become the groups in the sidebar.
- Search, star favorites, and move through the list with the arrow keys. Each sound plays as you land on it.
- Add a sound with its loudest point or its start on the playhead. Whooshes and risers can hit exactly on the cut.
- It uses a free track and never overwrites a clip that is already there.

**No sounds are included.** Bring your own, and check their licences.

## What you need

DaVinci Resolve **Studio** 19.0.2 or later on a Mac. The free edition doesn't support this kind of plugin. The code has parts for Windows, but nobody has tried it there yet and the installer is for Mac only.

## Install

1. Download this repository and open a terminal in its folder.
2. Run `./install.sh`. The first time, macOS asks for your password, because Resolve's plugin folder belongs to the system.
3. Restart Resolve and open **Workspace > Workflow Integrations > Sound Library**.
4. Choose your sound folder.

The installer copies Blackmagic's connector, `WorkflowIntegration.node`, from your own copy of Resolve. It isn't part of this repository.

## Keys

| Key | What it does |
|---|---|
| ↑ ↓ | Previous or next sound |
| Space | Play or pause |
| Enter | Add at the playhead |
| S | Star |
| / | Search |

## Names, makers and layers

Without an index, sounds are listed by file name. For makers, packs and low, mid and high layers, put a `library.js` in the sound folder:

```js
window.LIBRARY=[{"file":"Risers/Example.wav","name":"Example","by":"Maker - Pack","cat":"Risers","dur":3.0,"hit":2.5,"layer":"High","label":"","src":[]}];
```

`dur` and `hit` are in seconds, and `hit` is the loudest point. The part after `=` must be valid JSON.

## Change the look

The styling is in `plugin/com.shotbyben.soundlibrary/ui/theme.css`. Change `--accent` to recolor the plugin.

## Tests

`npm install`, then `npm test` for the placement and file reading, and `npm run test:window` for the whole plugin. They use a stand-in for Resolve and generated sounds, so they don't need Resolve.

## Licence

MIT
