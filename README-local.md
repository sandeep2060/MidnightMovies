# MidnightMovies

A responsive React + Vite frontend starter for a movie and series discovery platform.

## Features
- Responsive home page with featured title and curated rows
- Explore page with title search, type filters, and genre filters
- Movie/series detail page with a video-player placeholder
- My List saved locally in browser `localStorage`
- Plain CSS styling (no Tailwind)

## Requirements
- Node.js 18 or newer
- npm

## Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite (usually http://localhost:5173).

## Production build
```bash
npm run build
npm run preview
```

## Deploy to Vercel
1. Push this project to your GitHub repository.
2. In Vercel, import the repository.
3. Framework preset: Vite.
4. Build command: `npm run build`.
5. Output directory: `dist`.
6. Deploy.

## Important: video playback
This is a frontend starter, not a movie hosting service. The watch page intentionally contains a preview placeholder. To enable playback, integrate a video provider or storage/CDN for videos you own or are licensed to distribute. Do not upload or stream copyrighted movies without permission.

## Images and demo data
The sample catalogue is in `src/data/movies.js`. Poster/backdrop images use TMDB image CDN paths. Replace the demo data and image references with content you are authorized to use.

## Project structure
```text
MidnightMovies/
├── index.html
├── package.json
├── vite.config.js
├── README.md
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── styles.css
    ├── data/
    │   └── movies.js
    ├── components/
    │   ├── Navbar.jsx
    │   ├── MovieCard.jsx
    │   └── MovieRow.jsx
    └── pages/
        ├── Home.jsx
        ├── Explore.jsx
        ├── Watch.jsx
        └── MyList.jsx
```
