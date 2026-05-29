# Deal Hunter Astana

Price comparison web app for Astana grocery and retail deals. The app combines cached catalog data, live Minprice search, product cards, favorites, cart, price analytics, store price comparison, infinite catalog loading, mobile bottom navigation, and light/dark Japanese-themed UI.

## Stack

- React 19 + TypeScript + Vite
- Express API
- Cached catalog data in `server/data/cache`
- Railway-ready production server

## Local Development

```bash
npm install
npm run dev
```

Web: `http://localhost:5173`  
API: `http://localhost:4317`

## Production

```bash
npm run build
npm start
```

The Express server serves both `/api/*` routes and the built React app from `dist`.

## Railway

`railway.json` is included:

- Build command: `npm run build`
- Start command: `npm start`
- Healthcheck: `/api/health`
