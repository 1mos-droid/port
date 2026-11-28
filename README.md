# Portfolio (2026)

Static site, no build step, no framework, no CDN scripts, no tracking. Fonts are self-hosted.

```
index.html                          the page
css/site.css                        all page styles (light + dark themes)
fonts/                              Geist + Geist Mono variable woff2 (SIL OFL, see fonts/OFL.txt)
js/site.js                          theme toggle, copy email, local time, magnetic buttons, scroll reveal, HCI heuristic highlights
js/pluck-string.js                  <pluck-string>: string you can pluck (footer) (wave-equation sim)
js/door-code.js                     <door-code-demo>: playable Bambɔ check-in (door code, GPS, lockout)
js/vm-desk.js                       <vm-desk>: playable HyperOS desktop (open a file in a disposable VM, throw it away)
Kumesi_Moses_Mawulolo_Resume.pdf    one-page CV (generated from cv/resume.html)
cv/resume.html                      CV source; print to A4 PDF to regenerate
img/                                screenshots (WebP)
```

## Design

Modelled on the portfolios studied in Nov 2026 (emilkowal.ski, samuelkraft.com, paco.me, dennissnellenberg.com): one typeface (Geist, self-hosted in `fonts/`, SIL OFL), neutral greys with a single orange accent, large type, big screenshot panels, case studies in expandable sections, and a dark closing contact block.

The three demos are vanilla custom elements in shadow DOM. They read the page's CSS custom properties (`--bg --surface --text --text-2 --line --accent --font-sans --font-mono`), so theme changes reach them. Each element's light-DOM children are its no-JS fallback.

Accessibility: skip link, landmarks, visible focus, AA contrast in both themes, `prefers-reduced-motion` respected, works with JS off.

Photo: put a portrait at `img/me.jpg` (4:5). Until it exists the hero shows a "KM" panel.

If you change the lockout constants in `js/door-code.js`, update the matching note in `index.html`.

## Local preview

`python3 -m http.server 4321` from this folder, then open http://127.0.0.1:4321/. Opening the file directly won't work because the ES modules need http.

## Repositories and hosting

The same code lives in two GitHub repos: `1mos-droid/damise` (source of https://damise-1free.web.app, deployed with Firebase as below) and `1mos-droid/port` (https://1mosdroid.vercel.app). `vercel.json` tells Vercel to serve the files as they are, with no build step; Firebase ignores it.

## Deploy

From this folder, run `firebase deploy --only hosting`. `firebase.json` targets the `damise-1free` site. It excludes the `.md` files and the `cv/` source, and redirects the old resume links to the new PDF. To undo a deploy, roll back in Firebase console → Hosting → Release history.
