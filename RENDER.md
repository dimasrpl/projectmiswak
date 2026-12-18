# Render backend

The site remains on GitHub Pages; Render runs the admin API. In Render, create a
new Blueprint from this repository and apply `render.yaml`. The Docker image
uses the committed Bun lockfile. The blueprint generates `SESSION_SECRET` and
allows browser requests from `https://dimasrpl.github.io`.

The Pages workflow points to
`https://projectmiswak-dimasrpl-admin-api.onrender.com` by default. If Render
assigns a different service URL, add a repository Actions variable named
`VITE_API_BASE_URL` with the actual URL and rerun the Pages deployment.

Add `dimasrpl.github.io` to Firebase Authentication's authorized domains for
Google sign-in. The free Render service may sleep when idle; CAPTCHA state,
login rate limits, and security-event logs are in memory and reset on restarts.
