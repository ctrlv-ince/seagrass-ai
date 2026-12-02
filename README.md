# 🌿 Seagrass — AI-Powered Meadow Assessment & Decision Support

An integrated system for seagrass meadow monitoring, species detection, and wave attenuation prediction. Built for marine researchers and coastal managers conducting field surveys.

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Clients                             │
│  ┌──────────────┐              ┌──────────────────┐     │
│  │   Web App    │              │   Mobile App     │     │
│  │  React/Vite  │              │  Expo/React Native│    │
│  │  TypeScript  │              │  TypeScript      │     │
│  │  Leaflet/    │              │  Camera/GPS      │     │
│  │  MapLibre GL │              │  Offline-first   │     │
│  └──────┬───────┘              └────────┬─────────┘     │
│         │                               │               │
└─────────┼───────────────────────────────┼───────────────┘
          │          REST / JSON          │
          └──────────────┬────────────────┘
                         ▼
┌─────────────────────────────────────────────────────────┐
│                   Backend API                           │
│              FastAPI · Python · Async                   │
│  ┌─────────────┐ ┌──────────────┐ ┌──────────────────┐ │
│  │  YOLOv11    │ │  Wave Atten. │ │  Spatial Queries │ │
│  │  Detection  │ │  Regression  │ │  GeoJSON / Maps  │ │
│  └─────────────┘ └──────────────┘ └──────────────────┘ │
│                         │                               │
│              ┌──────────┴──────────┐                    │
│              ▼                     ▼                    │
│     Supabase PostgreSQL      Supabase Storage           │
│     + PostGIS (spatial)      (images, models)           │
└─────────────────────────────────────────────────────────┘
```

## Project Structure

```
seagrass/
├── backend/     Python · FastAPI · YOLOv11 · SQLAlchemy + Supabase PostGIS
├── web/         React · Vite · TypeScript · Leaflet · TanStack Query
└── mobile/      React Native · Expo · TypeScript · Offline-first
```

## Quickstart

### Prerequisites

- Python 3.11+
- Node.js 20+
- [Supabase](https://supabase.com) account (free tier works) — PostgreSQL + PostGIS included
- (Optional) CUDA-compatible GPU for ML inference

### Backend

```bash
cd backend
python -m venv venv

# Windows
.\venv\Scripts\activate
# macOS/Linux
source venv/bin/activate

pip install -r requirements.txt
# For ML/inference dependencies (adds ~2GB):
pip install -r requirements-ml.txt

cp .env.example .env
# Edit .env with your Supabase database URL and storage credentials
# Find connection string: Dashboard → Settings → Database → Connection string → URI

uvicorn app.main:app --reload
```

API docs available at `http://localhost:8000/docs`

### Web App

```bash
cd web
npm install
cp .env.example .env
# Edit .env with API URL and map tokens

npm run dev
```

Open `http://localhost:5173`

### Mobile App

```bash
cd mobile
npm install
cp .env.example .env
# Edit .env with API URL

npx expo start
```

Scan the QR code with Expo Go, or press `a` for Android / `i` for iOS simulator.

## Deploy to Vercel and Render

The web app is deployed separately from the API. Push this repository to a Git provider, then connect it to both services.

### Backend on Render

1. In Render, create a **Blueprint** from this repository. It reads the root `render.yaml` and creates the `seagrass-api` web service.
2. Add the service environment variables when prompted. Set `DATABASE_URL` to the Supabase transaction pooler URL, using the `postgresql+asyncpg://` scheme. Set the Supabase URL and service role key, plus the S3-compatible storage credentials if image storage is needed. Add the Groq and Azure Speech keys if those features are needed.
3. Once Render gives the API a URL, verify `https://<render-service>.onrender.com/health` returns a healthy response.

### Frontend on Vercel

1. Import the same repository into Vercel and set the project **Root Directory** to `web`.
2. Use the Vite defaults: build command `npm run build`, output directory `dist`, install command `npm install` (or `npm ci`). `web/vercel.json` keeps client-side routes working on refresh.
3. Add these environment variables in Vercel for **Production** (and Preview if desired):
   - `VITE_API_URL=https://<render-service>.onrender.com/api/v1`
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Supabase auth
   - `VITE_MAPBOX_TOKEN` only if using Mapbox-backed features

### Connect CORS

After Vercel assigns the production domain, set Render's `CORS_ORIGINS` to a JSON array containing that exact origin, for example `["https://your-project.vercel.app"]`. Add any custom domain as another item. Redeploy the Render service after changing it. The browser API URL includes `/api/v1`; the health check URL does not.

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Backend** | FastAPI, SQLAlchemy, asyncpg | Async REST API |
| **Database** | Supabase (PostgreSQL + PostGIS) | Spatial data, surveys |
| **AI/CV** | YOLOv11, ONNX Runtime | Seagrass species detection |
| **Science** | NumPy, SciPy, scikit-learn | Wave attenuation modeling |
| **Storage** | Supabase Storage (S3-compatible) | Survey images, ML models |
| **Web** | React, Vite, TypeScript | Dashboard & GIS viewer |
| **Mobile** | Expo, React Native | Field data collection |
| **Maps** | Leaflet, MapLibre GL, react-native-maps | Geospatial visualization |

## License

TBD
