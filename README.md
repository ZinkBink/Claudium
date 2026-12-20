# Claudium

> **Claudium is an independent project. It is not affiliated with, endorsed by or sponsored by Anthropic.** "Claude" is a trademark of Anthropic.
>
> Claudium was made with assistance from Claude, Anthropic's AI assistant.

A Chrome-style browser for Windows 10/11, made for web games such as Eaglercraft. It opens on [Eaglercraft Ranked](https://play.eaglercraftranked.com/client/current/) by default. It is not affiliated with, endorsed by or sponsored by Eaglercraft Ranked.

## Download

Get **ClaudiumSetup.exe** from the [latest release](../../releases/latest) and run it.

- It installs for your user only (no admin needed) and adds Start menu and desktop shortcuts. Uninstall it from Settings → Apps.
- **"Windows protected your PC"**: the installer isn't code-signed, so Windows SmartScreen warns about it. Click **More info → Run anyway**. You can also build it yourself from this source code (see below).
- Your bookmarks, history and settings are stored only on your own PC in `%APPDATA%\Claudium`. Installing a newer version keeps them, and uninstalling leaves them there.
- There's no auto-update. Download each new release from the Releases page.

## Features

- **Cursor recentre for pointer-lock games.** When a game releases the mouse (for example pressing E for the inventory in Eaglercraft), the cursor jumps to the centre of the page, like Minecraft Java does. Alt-tabbing or switching tabs doesn't trigger it. Turn it off, or set "always" / "never" per site, in Settings → Games.
- **No keyboard shortcuts except F11** (full screen), so games get every key: Ctrl+W, Ctrl+R, F5 and so on. Use the tab strip, toolbar and ⋮ menu for browser actions.
- Chrome-style tabs (drag to reorder, pin, mute, reopen closed tab from the tab menu, restore the previous session), an address bar with suggestions, bookmarks and bookmarks bar, history, downloads, find in page, per-site zoom, print and developer tools.
- Settings for search engine, startup pages, home page, clearing browsing data and site permissions.

## Building from source

You need [Node.js](https://nodejs.org) 22 or newer. In PowerShell, in the project folder:

| Command | What it does |
| --- | --- |
| `npm install` | Installs everything (run once, and again after `package.json` changes) |
| `npm run dev` | Runs Claudium from source, with live reload of the UI |
| `npm run dist` | Builds the installer: `dist\ClaudiumSetup.exe` |
| `npm test` | Unit tests (cursor maths, URL handling) |
| `npm run typecheck` | Checks the TypeScript |
| `npm run icons` | Regenerates `build\icon.ico` and `build\icon.png` from the drawing in `scripts\make-icons.mjs` |

### Troubleshooting

- **"running scripts is disabled on this system"**: run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
- **"Electron uninstall"** when starting: newer npm versions skip packages' install scripts, including Electron's download. Run `node node_modules/electron/install.js`, or approve it once with `npm install-scripts approve electron` and run `npm install` again. The other packages npm lists under `install-scripts` (koffi, esbuild, electron-winstaller) work without theirs.

### Updating Electron

```
npm install --save-dev electron@latest
node node_modules/electron/install.js   # only if npm run dev says "Electron uninstall"
npm test
npm run dev                              # check it still works, including test\pointerlock.html
npm run dist
```

Electron releases a new major version roughly every 8 weeks. Check https://releases.electronjs.org for breaking changes to `BaseWindow`, `WebContentsView` and `session`, which are the APIs Claudium relies on. koffi talks to Windows directly and normally needs no change when Electron is updated.

### Releasing a new version

1. Bump `"version"` in `package.json` (for example `1.0.1`).
2. Commit and push.
3. Run `npm run dist`.
4. On GitHub, create a release tagged `v1.0.1` and attach `dist\ClaudiumSetup.exe`.

## How the cursor recentre works

`src/preload/tab.ts` sends `locked` / `unlocked` to the main process when pointer lock changes. In `src/main/cursor/recentre.ts`, main checks that the Claudium window is focused and the tab is visible. It then works out the centre of the tab's view in screen pixels (DPI-aware, so it's correct at 100/125/150% scaling and on other monitors) and calls `SetCursorPos` in user32.dll through [koffi](https://koffi.dev). It also sends a synthetic `mouseMove` so the game sees the cursor in the centre straight away, and checks once 16 ms later in case Chromium moved the cursor back.

### Test page

Run `npm run dev` and type the full path of `test\pointerlock.html` into the address bar (for example `C:\path\to\Claudium\test\pointerlock.html`). Click to lock the mouse, then press E to release it. The top-left panel shows:

- where the first mouse move landed compared with the centre (PASS within 2 px)
- the first movementX/Y after you re-lock (flags a JUMP over 100 px)

## Security

- Tabs run with `contextIsolation`, `sandbox` and no Node.js. Web pages get no API from the preload.
- Only Claudium's own `claudium://` pages get `window.claudium`. Main re-checks the sender's frame URL on every call, and web pages can't navigate or link to `claudium://`.
- Every IPC message is validated in `src/main/ipc.ts` and `src/main/page-api.ts`.
- Pointer lock and fullscreen are allowed automatically. Camera, microphone, notifications, location and similar ask first, Chrome-style, and the choice is remembered per site (Settings → Privacy → Site settings).
- Certificate errors show a warning page and are never silently allowed.
- Sites see a normal Chrome user agent (the "Electron" part is removed).

## Project layout

- `src/main`: Electron main process (windows, tabs, IPC guard, storage); `src/main/cursor`: the cursor recentre
- `src/preload`: `tab.ts` (every tab) and `ui.ts` (browser UI only)
- `src/renderer/ui`: tab strip, toolbar, find bar
- `src/renderer/pages`: claudium://newtab, settings, history, bookmarks, downloads, about, certerror
- `src/shared`: types and pure helpers used everywhere
- `build`: icons; `scripts`: icon generator; `test`: unit tests and the pointer-lock test page

## License

Public domain, under [the Unlicense](LICENSE). You can use, copy, change and distribute all of the source code for any purpose, with no copyright notice or credit required.
