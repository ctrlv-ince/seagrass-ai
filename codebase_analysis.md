# 🌿 Seagrass AI — Codebase Analysis, ERD & Improvement Suggestions

---

## 1. Architecture Overview

Seagrass AI is a **full-stack marine science platform** for seagrass meadow monitoring with three deployment surfaces:

| Layer | Stack | Purpose |
|-------|-------|---------|
| **Backend** | FastAPI + SQLAlchemy + asyncpg | Async REST API, YOLOv11 inference, wave modeling |
| **Database** | Supabase PostgreSQL + PostGIS | Spatial data, surveys, user profiles |
| **Storage** | Supabase Storage (S3-compatible) | Survey images, ML models |
| **Web** | React + Vite + TypeScript + Leaflet | Dashboard & GIS viewer |
| **Mobile** | Expo + React Native | Field data collection (offline-first) |

### API Surface

| Router | Prefix | Auth | Key Endpoints |
|--------|--------|------|---------------|
| [`surveys.py`](file:///c:/seagrass/backend/app/api/surveys.py) | `/api/surveys` | None | CRUD, image upload, transects, quadrats |
| [`detections.py`](file:///c:/seagrass/backend/app/api/detections.py) | `/api/detections` | None | YOLOv11 analyze, species list |
| [`predictions.py`](file:///c:/seagrass/backend/app/api/predictions.py) | `/api/predictions` | None | Wave attenuation modeling |
| [`maps.py`](file:///c:/seagrass/backend/app/api/maps.py) | `/api/maps` | None | GeoJSON FeatureCollections |
| [`admin.py`](file:///c:/seagrass/backend/app/api/admin.py) | `/api/admin` | `require_admin` | User mgmt, species CRUD, analytics, system diagnostics |

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    USER_PROFILES {
        uuid id PK
        uuid auth_user_id UK "Supabase Auth link"
        varchar(320) email "NOT NULL, indexed"
        varchar(255) full_name
        varchar(20) role "CHECK: admin | user"
        boolean is_active "default true"
        timestamptz created_at
        timestamptz updated_at
    }

    SPECIES {
        uuid id PK
        varchar(255) scientific_name UK "NOT NULL, indexed"
        varchar(255) common_name
        text description
        timestamptz created_at
    }

    SURVEYS {
        uuid id PK
        varchar(255) title "NOT NULL"
        text description
        varchar(255) surveyor_name
        varchar(255) location_name
        geometry center_point "POINT 4326, GIST indexed"
        varchar(50) status "default: draft"
        timestamptz started_at
        timestamptz completed_at
        timestamptz created_at "indexed DESC"
        timestamptz updated_at
    }

    SURVEY_IMAGES {
        uuid id PK
        uuid survey_id FK "→ surveys.id CASCADE"
        varchar(512) filename "NOT NULL"
        varchar(1024) s3_key "NOT NULL"
        varchar(100) content_type "default: image/jpeg"
        double gps_latitude
        double gps_longitude
        geometry location "POINT 4326, GIST indexed"
        timestamptz captured_at
        timestamptz created_at
    }

    TRANSECTS {
        uuid id PK
        uuid survey_id FK "→ surveys.id CASCADE"
        varchar(255) name "NOT NULL"
        geometry geometry "LINESTRING 4326, GIST indexed"
        timestamptz created_at
    }

    QUADRATS {
        uuid id PK
        uuid transect_id FK "→ transects.id CASCADE"
        double position_along_transect "NOT NULL"
        geometry location "POINT 4326, GIST indexed"
        double coverage_percent
        uuid species_id FK "→ species.id SET NULL"
        timestamptz created_at
    }

    WAVE_ATTENUATION_PREDICTIONS {
        uuid id PK
        uuid survey_id FK "→ surveys.id CASCADE"
        varchar(50) model_version "NOT NULL"
        double seagrass_density "NOT NULL (shoots per m²)"
        double blade_length_cm "NOT NULL"
        double water_depth_m "NOT NULL"
        double wave_height_m "NOT NULL"
        double wave_period_s "NOT NULL"
        double attenuation_percent "NOT NULL"
        double confidence_lower
        double confidence_upper
        jsonb raw_output
        timestamptz created_at
    }

    SURVEYS ||--o{ SURVEY_IMAGES : "has many"
    SURVEYS ||--o{ TRANSECTS : "has many"
    SURVEYS ||--o{ WAVE_ATTENUATION_PREDICTIONS : "has many"
    TRANSECTS ||--o{ QUADRATS : "has many"
    SPECIES ||--o{ QUADRATS : "observed in"
```

---

## 3. Database Tables — Detailed Breakdown

### 3.1 `user_profiles`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `UUID` | PK, `gen_random_uuid()` | Internal app ID |
| `auth_user_id` | `UUID` | UNIQUE, NOT NULL, indexed | Links to `auth.users` in Supabase |
| `email` | `VARCHAR(320)` | NOT NULL, indexed | |
| `full_name` | `VARCHAR(255)` | nullable | |
| `role` | `VARCHAR(20)` | CHECK `IN ('admin','user')`, default `'user'` | |
| `is_active` | `BOOLEAN` | NOT NULL, default `true` | Soft-delete / disable |
| `created_at` | `TIMESTAMPTZ` | default `now()` | |
| `updated_at` | `TIMESTAMPTZ` | default `now()`, auto-update | |

> **Trigger**: `on_auth_user_created` on `auth.users` auto-inserts into `user_profiles`.

### 3.2 `species`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `UUID` | PK | |
| `scientific_name` | `VARCHAR(255)` | UNIQUE, NOT NULL | e.g. *Enhalus acoroides* |
| `common_name` | `VARCHAR(255)` | nullable | e.g. "Ribbon Seagrass" |
| `description` | `TEXT` | nullable | Ecological description |
| `created_at` | `TIMESTAMPTZ` | default `now()` | |

> Seeded with 5 Indo-Pacific species.

### 3.3 `surveys`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `UUID` | PK | |
| `title` | `VARCHAR(255)` | NOT NULL | |
| `description` | `TEXT` | nullable | |
| `surveyor_name` | `VARCHAR(255)` | nullable | Free-text, not FK to users |
| `location_name` | `VARCHAR(255)` | nullable | |
| `center_point` | `GEOMETRY(POINT, 4326)` | GIST indexed | |
| `status` | `VARCHAR(50)` | default `'draft'` | `draft`, `in_progress`, `completed` |
| `started_at` | `TIMESTAMPTZ` | nullable | |
| `completed_at` | `TIMESTAMPTZ` | nullable | |
| `created_at` | `TIMESTAMPTZ` | indexed DESC | |
| `updated_at` | `TIMESTAMPTZ` | auto-update | |

### 3.4 `survey_images`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `UUID` | PK | |
| `survey_id` | `UUID` | FK → `surveys.id` CASCADE | |
| `filename` | `VARCHAR(512)` | NOT NULL | Original filename |
| `s3_key` | `VARCHAR(1024)` | NOT NULL | Supabase Storage path |
| `content_type` | `VARCHAR(100)` | default `image/jpeg` | |
| `gps_latitude` | `DOUBLE` | nullable | Redundant with `location` |
| `gps_longitude` | `DOUBLE` | nullable | Redundant with `location` |
| `location` | `GEOMETRY(POINT, 4326)` | GIST indexed | |
| `captured_at` | `TIMESTAMPTZ` | nullable | |
| `created_at` | `TIMESTAMPTZ` | default `now()` | |

### 3.5 `transects`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `UUID` | PK | |
| `survey_id` | `UUID` | FK → `surveys.id` CASCADE, indexed | |
| `name` | `VARCHAR(255)` | NOT NULL | e.g. "T1", "Transect Alpha" |
| `geometry` | `GEOMETRY(LINESTRING, 4326)` | NOT NULL, GIST indexed | |
| `created_at` | `TIMESTAMPTZ` | default `now()` | |

### 3.6 `quadrats`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `UUID` | PK | |
| `transect_id` | `UUID` | FK → `transects.id` CASCADE, indexed | |
| `position_along_transect` | `DOUBLE` | NOT NULL | 0.0 – 1.0 normalized position |
| `location` | `GEOMETRY(POINT, 4326)` | NOT NULL, GIST indexed | |
| `coverage_percent` | `DOUBLE` | nullable | 0 – 100 |
| `species_id` | `UUID` | FK → `species.id` SET NULL | Single species per quadrat |
| `created_at` | `TIMESTAMPTZ` | default `now()` | |

### 3.7 `wave_attenuation_predictions`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `UUID` | PK | |
| `survey_id` | `UUID` | FK → `surveys.id` CASCADE, nullable | |
| `model_version` | `VARCHAR(50)` | NOT NULL | e.g. "mendez-losada-v1" |
| `seagrass_density` | `DOUBLE` | NOT NULL | Shoots/m² |
| `blade_length_cm` | `DOUBLE` | NOT NULL | |
| `water_depth_m` | `DOUBLE` | NOT NULL | |
| `wave_height_m` | `DOUBLE` | NOT NULL | Incident H₀ |
| `wave_period_s` | `DOUBLE` | NOT NULL | Peak period T |
| `attenuation_percent` | `DOUBLE` | NOT NULL | Result: % energy dissipated |
| `confidence_lower` | `DOUBLE` | nullable | CI bound |
| `confidence_upper` | `DOUBLE` | nullable | CI bound |
| `raw_output` | `JSONB` | nullable | Full model output for debugging |
| `created_at` | `TIMESTAMPTZ` | default `now()` | |

---

## 4. Relationship Summary

| Parent | Child | Cardinality | On Delete |
|--------|-------|-------------|-----------|
| `surveys` | `survey_images` | 1:N | **CASCADE** |
| `surveys` | `transects` | 1:N | **CASCADE** |
| `surveys` | `wave_attenuation_predictions` | 1:N | **CASCADE** |
| `transects` | `quadrats` | 1:N | **CASCADE** |
| `species` | `quadrats` | 1:N | **SET NULL** |
| `auth.users` *(Supabase)* | `user_profiles` | 1:1 | *(trigger sync)* |

> [!NOTE]
> `user_profiles` is **not** FK-linked to `surveys`. Surveys use a free-text `surveyor_name` field with no referential integrity to the user table.

---

## 5. Suggested Improvements

### 🔴 Critical — Data Integrity & Security

#### 5.1 Link Surveys to Users (FK)

**Problem**: [`surveys.surveyor_name`](file:///c:/seagrass/backend/app/models/survey.py#L31) is free-text with no FK to `user_profiles`. You cannot answer "which surveys did user X create?" or enforce ownership.

**Fix**: Add `created_by UUID REFERENCES user_profiles(id)` to `surveys`. Keep `surveyor_name` as display-only metadata.

```diff
 # models/survey.py
+ created_by: Mapped[uuid.UUID | None] = mapped_column(
+     UUID(as_uuid=True), ForeignKey("user_profiles.id"), index=True
+ )
  surveyor_name: Mapped[str | None] = mapped_column(String(255))
```

#### 5.2 Public Endpoints Are Unauthenticated

**Problem**: All survey, detection, prediction, and map endpoints have **zero auth**. Only `admin.py` has `require_admin`. Any anonymous client can create/delete surveys, upload images, and run inference.

**Fix**: Apply `Depends(get_current_user)` to all mutation routes (`POST`, `PATCH`, `DELETE`) and sensitive reads. At minimum:

```python
# surveys.py
@router.post("/", ..., dependencies=[Depends(get_current_user)])
@router.patch("/{survey_id}", ..., dependencies=[Depends(get_current_user)])
@router.delete("/{survey_id}", ..., dependencies=[Depends(get_current_user)])
```

#### 5.3 Missing `detections` Table

**Problem**: The `/api/detections/analyze` endpoint runs YOLOv11 inference and returns results, but **nothing is persisted** to the database. Detection results (bounding boxes, species classification, confidence scores) are ephemeral — lost on response.

**Fix**: Add a `detections` table:

```sql
CREATE TABLE IF NOT EXISTS detections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    survey_image_id UUID REFERENCES survey_images(id) ON DELETE CASCADE,
    species_id UUID REFERENCES species(id) ON DELETE SET NULL,
    confidence DOUBLE PRECISION NOT NULL,
    bbox_x DOUBLE PRECISION,
    bbox_y DOUBLE PRECISION,
    bbox_width DOUBLE PRECISION,
    bbox_height DOUBLE PRECISION,
    coverage_percent DOUBLE PRECISION,
    blade_length_cm DOUBLE PRECISION,
    shoot_density DOUBLE PRECISION,
    model_version VARCHAR(50) NOT NULL,
    raw_output JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);
```

---

### 🟡 Moderate — Schema & API Design

#### 5.4 Quadrats Support Only One Species

**Problem**: [`quadrats.species_id`](file:///c:/seagrass/backend/app/models/seagrass.py#L78-L80) is a single FK. In real-world benthic ecology, a single quadrat can contain **multiple co-occurring species** (mixed meadows are the norm in Indo-Pacific).

**Fix**: Introduce a `quadrat_species` junction table:

```sql
CREATE TABLE quadrat_species (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quadrat_id UUID REFERENCES quadrats(id) ON DELETE CASCADE,
    species_id UUID REFERENCES species(id) ON DELETE SET NULL,
    coverage_percent DOUBLE PRECISION,  -- per-species coverage within quadrat
    UNIQUE(quadrat_id, species_id)
);
```

#### 5.5 Redundant GPS Columns on `survey_images`

**Problem**: `gps_latitude`, `gps_longitude`, and `location` (PostGIS POINT) all store the same spatial data. The lat/lng scalars aren't derived from the geometry — they're set independently, risking inconsistency.

**Fix**: Drop `gps_latitude`/`gps_longitude` columns. Extract coordinates from the PostGIS point using `ST_X(location)` and `ST_Y(location)` in queries and API responses.

#### 5.6 Status Field Is Unvalidated in DB

**Problem**: [`surveys.status`](file:///c:/seagrass/backend/app/models/survey.py#L34) is `VARCHAR(50)` with no `CHECK` constraint (unlike `user_profiles.role`). The Pydantic schema validates `draft|in_progress|completed`, but the DB allows anything.

**Fix**: Add a CHECK constraint:
```sql
ALTER TABLE surveys ADD CONSTRAINT ck_surveys_status
    CHECK (status IN ('draft', 'in_progress', 'completed'));
```

Or use a PostgreSQL `ENUM` type.

#### 5.7 No `updated_at` on Most Tables

**Problem**: Only `surveys` and `user_profiles` have `updated_at`. Tables like `species`, `transects`, `quadrats`, and `wave_attenuation_predictions` lack update timestamps, making audit trails incomplete.

**Fix**: Add `updated_at TIMESTAMPTZ DEFAULT now()` with `onupdate=func.now()` to all mutable tables.

---

### 🟢 Nice-to-Have — Performance & Scalability

#### 5.8 Alembic Migrations Are Empty

**Problem**: The [`alembic/versions/`](file:///c:/seagrass/backend/alembic) directory exists but appears to have no migration files. Schema changes rely on running [`supabase_setup.sql`](file:///c:/seagrass/backend/supabase_setup.sql) manually.

**Fix**: Generate an initial Alembic revision from the current models and use Alembic for all future schema changes:
```bash
alembic revision --autogenerate -m "initial schema"
```

#### 5.9 In-Memory Cache Has No Size Bound

**Problem**: [`response_cache`](file:///c:/seagrass/backend/app/services/cache.py) is a TTL-based in-memory dict. With enough distinct `survey_id` and `transect_id` combinations in map GeoJSON cache keys, memory grows unbounded.

**Fix**: Add an LRU eviction cap (e.g., max 1000 entries) or switch to Redis for shared caching in multi-worker deployments.

#### 5.10 `_format_survey_response` Always Returns `null` Coordinates

**Problem**: In [`surveys.py` L39-48](file:///c:/seagrass/backend/app/api/surveys.py#L39-L48), the `_format_survey_response` function has an empty `try/pass` block for coordinate extraction. `center_latitude` and `center_longitude` are always `None` in GET responses.

**Fix**: Use PostGIS functions to extract coordinates:
```python
from geoalchemy2.functions import ST_X, ST_Y

# In the query:
select(Survey, ST_X(Survey.center_point).label("lng"), ST_Y(Survey.center_point).label("lat"))
```

#### 5.11 Predictions Endpoint Commits Inside Route

**Problem**: [`predictions.py` L55-56](file:///c:/seagrass/backend/app/api/predictions.py#L55-L56) calls `await db.commit()` explicitly, while all other routes rely on the session-scoped auto-commit in [`get_db()`](file:///c:/seagrass/backend/app/database.py#L67-L83). This double-commit pattern can cause subtle issues.

**Fix**: Remove the explicit `db.commit()` from the predictions route; let `get_db()` handle it.

#### 5.12 No Soft Delete for Surveys

**Problem**: Survey deletion is a hard `CASCADE` that destroys all child records (images, transects, quadrats, predictions). For a scientific data platform, this is risky.

**Fix**: Add `is_deleted BOOLEAN DEFAULT false` and `deleted_at TIMESTAMPTZ` columns. Filter active surveys with `WHERE is_deleted = false`.

---

## 6. Priority Matrix

| # | Issue | Severity | Effort | Impact |
|---|-------|----------|--------|--------|
| 5.2 | Unauthenticated public endpoints | 🔴 Critical | Low | Security |
| 5.1 | Surveys not linked to users | 🔴 Critical | Low | Data integrity |
| 5.3 | Detection results not persisted | 🔴 Critical | Medium | Data loss |
| 5.10 | Coordinates always null in response | 🟡 Moderate | Low | Bug fix |
| 5.6 | Status field unvalidated in DB | 🟡 Moderate | Low | Data integrity |
| 5.4 | Single species per quadrat | 🟡 Moderate | Medium | Scientific accuracy |
| 5.11 | Double-commit in predictions | 🟡 Moderate | Low | Consistency |
| 5.7 | Missing `updated_at` columns | 🟡 Moderate | Low | Audit trail |
| 5.5 | Redundant GPS columns | 🟢 Nice | Low | Schema cleanliness |
| 5.8 | No Alembic migrations | 🟢 Nice | Medium | Maintainability |
| 5.9 | Unbounded cache | 🟢 Nice | Low | Memory safety |
| 5.12 | No soft delete | 🟢 Nice | Medium | Data preservation |

---

> [!IMPORTANT]
> The top three priorities are: **secure the endpoints** (5.2), **link surveys to users** (5.1), and **persist detection results** (5.3). These represent active security exposure and data loss in the current schema.
