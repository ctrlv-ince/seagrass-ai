# Seagrass Assessment System Flowcharts

These diagrams describe the current repository and assume the seagrass image dataset is already available as the source of images to scan. The application analyzes an image submitted by a user; it does not currently ingest or batch-scan a dataset directory.

## 1. System architecture diagram

This first diagram shows system components and connections. It is an architecture diagram, so component boxes are appropriate; it is not intended to show step-by-step decisions.

```mermaid
flowchart TB
    subgraph People[People and data]
        Researcher[Researcher / coastal manager]
        Dataset[(Existing seagrass image dataset)]
    end

    subgraph Clients[Client applications]
        Web[Web dashboard<br/>React + Vite + TypeScript]
        Mobile[Mobile field app<br/>Expo + React Native]
        LocalDB[(Mobile SQLite<br/>surveys and sync queue)]
        Auth[Supabase Auth<br/>client sign-in]
    end

    subgraph API[Backend service]
        FastAPI[FastAPI application<br/>CORS, gzip, cache headers]
        SurveyAPI[Survey API<br/>surveys, images, transects, quadrats]
        DetectAPI[Detection API<br/>image validation and analysis]
        PredictAPI[Prediction API<br/>wave attenuation]
        MapAPI[Map API<br/>GeoJSON / spatial queries]
        AdminAPI[Admin and companion APIs]
        YOLO[YOLOService<br/>trained weights if available;<br/>heuristic fallback otherwise]
        Wave[WaveAttenuationModel]
        Cache[(Process-local response cache)]
        DBSession[SQLAlchemy async session]
    end

    subgraph Data[Persistence and external services]
        PG[(Supabase PostgreSQL<br/>PostGIS: profiles, species, surveys,<br/>images metadata, transects, quadrats,<br/>wave predictions)]
        Object[(Supabase Storage / S3-compatible<br/>survey image objects)]
        LLM[Groq / Azure Speech<br/>AI companion, when configured]
    end

    Researcher --> Web
    Researcher --> Mobile
    Dataset -->|select/capture an image| Web
    Dataset -->|select/capture an image| Mobile
    Mobile <-->|offline records and queued changes| LocalDB
    Web -. sign-in .-> Auth
    Mobile -. sign-in .-> Auth
    Web <-->|REST JSON and multipart image| FastAPI
    Mobile <-->|REST JSON and multipart image| FastAPI
    FastAPI --> SurveyAPI
    FastAPI --> DetectAPI
    FastAPI --> PredictAPI
    FastAPI --> MapAPI
    FastAPI --> AdminAPI
    SurveyAPI --> DBSession
    DetectAPI --> YOLO
    YOLO --> Wave
    DetectAPI -->|optional linked image upload + metadata| Object
    DetectAPI -->|optional survey image metadata| DBSession
    PredictAPI --> Wave
    PredictAPI --> DBSession
    MapAPI --> Cache
    SurveyAPI --> DBSession
    MapAPI --> DBSession
    AdminAPI --> DBSession
    DBSession <--> PG
    AdminAPI -. optional configured integrations .-> LLM
    Web -->|renders results, charts, maps, exports| Researcher
    Mobile -->|renders scan results and sync state| Researcher
```

### Main data responsibilities

- **Existing dataset:** supplies individual images for a scan. The current application does not run a training job over a dataset folder.
- **Web client:** survey dashboard, GIS views, image scanner, prediction views, and administration pages. It sends requests to `/api/v1`.
- **Mobile client:** field capture and survey workflows, local SQLite storage, and queued offline synchronization when connectivity returns.
- **FastAPI:** routes requests to survey, detection, prediction, mapping, admin, and companion services. SQLAlchemy sessions connect to PostgreSQL and are committed or rolled back at the request boundary.
- **PostgreSQL/PostGIS:** structured survey and spatial records. The detection response itself is returned to the caller; detections are not stored in a dedicated detections table.
- **Object storage:** stores an analyzed image only when a valid `survey_id` is supplied to the detection request. Without a survey association, scan output is transient.
- **Auth:** clients use Supabase Auth, but the current survey, detection, prediction, and map routes do not enforce authentication. Admin routes apply their own dependency checks.

## 2. System flowchart: end-to-end request and data path

**Symbol key:** rounded boxes = start/end, rectangles = process, diamonds = decision, slanted boxes = input/output, cylinders = data store.

```mermaid
flowchart TD
    Start([Start: researcher opens scanner]) --> Client{Choose client}
    Client -->|Web| Web[Open web scanner]
    Client -->|Mobile| Mobile[Open mobile capture]
    Web --> Image[/Select dataset image/]
    Mobile --> Online{Network available?}
    Online -->|Yes| MobileImage[/Capture or select image/]
    Online -->|No| Local[(Save image and survey locally in SQLite)]
    Local --> Retry{Network restored?}
    Retry -->|No| Local
    Retry -->|Yes| MobileImage
    Image --> Request[Send image and scan parameters]
    MobileImage --> Request
    Request --> API[FastAPI validates request and routes it]
    API --> Valid{Valid non-empty image?}
    Valid -->|No| Error[/Return validation error/]
    Valid -->|Yes| Model{Usable trained YOLO weights?}
    Model -->|Yes| Inference[Run current YOLO inference adapter]
    Model -->|No| Heuristic[Run ExG heuristic fallback]
    Inference --> Wave[Calculate wave attenuation]
    Heuristic --> Wave
    Wave --> Survey{Linked to an existing survey?}
    Survey -->|Yes| Upload[Upload image and save image metadata]
    Upload --> Storage[(Object storage + PostgreSQL)]
    Survey -->|No| Result[Return scan result without persistence]
    Storage --> Result
    Result --> Display[/Display scan results in client/]
    Error --> End([End])
    Display --> End
```

## 3. Program flowchart: scan an existing dataset image

```mermaid
flowchart TD
    Start([Start]) --> Ready[Dataset is available to the user]
    Ready --> Choose{Choose scan entry point}
    Choose -->|Web| WebPick[Open Scanner and select image]
    Choose -->|Mobile| MobilePick[Open Capture; take photo or select image]
    WebPick --> SurveyOpt{Attach to existing survey?}
    MobilePick --> SurveyOpt
    SurveyOpt -->|Yes| SurveyID[Set survey_id]
    SurveyOpt -->|No| NoSurvey[Leave survey_id empty]
    SurveyID --> Parameters[Provide environmental inputs<br/>depth, incident wave height,<br/>period, meadow width]
    NoSurvey --> Parameters
    Parameters --> Send[POST multipart image to<br/>/api/v1/detections/analyze]
    Send --> Validate{Image content type valid<br/>and body non-empty?}
    Validate -->|No| ClientError[Return HTTP 400 validation error]
    Validate -->|Yes| Decode[Decode image with Pillow<br/>and get dimensions]
    Decode --> Weights{Configured YOLO weights exist<br/>and Ultralytics loads them?}
    Weights -->|Yes| RealPath[Run YOLO inference path]
    Weights -->|No| Heuristic[Run ExG color heuristic<br/>and synthetic species/boxes]
    RealPath --> RealLimit[Current implementation returns raw<br/>Ultralytics result string only]
    Heuristic --> Coverage[Estimate green-pixel coverage<br/>with fallback for out-of-range values]
    Coverage --> Species[Choose species and estimate<br/>blade metrics, density, confidence,<br/>and bounding boxes]
    Species --> Wave[Calculate wave attenuation<br/>from estimated canopy + inputs]
    Wave --> Results[Assemble scan response]
    RealLimit --> Results
    Results --> Associate{Valid survey_id supplied<br/>and survey exists?}
    Associate -->|Yes| Upload[Upload image to object storage<br/>and insert survey_images metadata]
    Associate -->|No| Transient[Do not persist image or detections]
    Upload --> Response[Return response with image id / URL]
    Transient --> Response2[Return response without image id / URL]
    Response --> Present[Client shows scan output<br/>and optional box overlay]
    Response2 --> Present
    Present --> End([End])
    ClientError --> End
```

## 4. Program flowchart: broader survey and decision-support workflow

```mermaid
flowchart TD
    Start([Start field / analysis session]) --> Connectivity{Mobile online?}
    Connectivity -->|No| Local[Create or update survey locally<br/>in SQLite; queue sync work]
    Local --> CaptureLocal[Capture/select images and add<br/>available field metadata locally]
    CaptureLocal --> WaitNet[Wait for network availability]
    WaitNet --> Connectivity
    Connectivity -->|Yes| Survey{Create/select survey?}
    Survey -->|Create| CreateSurvey[POST survey metadata<br/>to Surveys API]
    Survey -->|Select| ExistingSurvey[GET survey list/detail]
    CreateSurvey --> FieldData[Add transects and quadrat points<br/>with coordinates / observations]
    ExistingSurvey --> FieldData
    FieldData --> Scan{Run image scan?}
    Scan -->|Yes| Analyze[Submit image and optional survey_id<br/>to Detection API]
    Scan -->|No| SaveField[Save field observations]
    Analyze --> Display[Review species, coverage,<br/>morphometrics, confidence,<br/>bounding boxes, wave result]
    Display --> Link{Image linked to valid survey?}
    Link -->|Yes| SaveImage[Store image object and<br/>survey_images record]
    Link -->|No| SaveField
    SaveImage --> SaveField
    SaveField --> Predict{Need separate wave prediction?}
    Predict -->|Yes| SubmitPrediction[POST canopy and wave inputs<br/>to Predictions API]
    SubmitPrediction --> PersistPrediction[Compute and persist<br/>wave prediction record]
    Predict -->|No| Map
    PersistPrediction --> Map[Request survey / transect / quadrat<br/>GeoJSON and render map]
    Map --> Export[Review dashboard and export/report<br/>from client where available]
    Export --> Sync{Queued mobile changes remain?}
    Sync -->|Yes| SyncAPI[When online, submit queued<br/>mobile changes to backend]
    SyncAPI --> End([End])
    Sync -->|No| End
```

## Dataset and model assumptions

The existing dataset is treated as a **source of scan images**. To get trained-model predictions, a compatible trained YOLO weights file must also be produced and placed at the configured `YOLO_MODEL_PATH` (default `backend/models/seagrass_yolov11.pt`). There is no dataset labeling, training, evaluation, or batch inference pipeline in this repository. The current YOLO branch is also a placeholder: it returns raw Ultralytics output rather than the structured result fields consumed by the scanner UI, so the trained-weights path is not yet end-to-end compatible with the scanner UI. When weights are unavailable, the heuristic path runs; its species labels, boxes, and morphometrics are synthetic estimates and should not be presented as validated model results.

## Key code entry points

| Concern | Files |
|---|---|
| API app, middleware, route mounting | `backend/app/main.py`, `backend/app/api/router.py` |
| Image scan endpoint and YOLO adapter | `backend/app/api/detections.py`, `backend/app/services/yolo_service.py` |
| Wave calculations and persisted prediction endpoint | `backend/app/services/wave_model.py`, `backend/app/api/predictions.py` |
| Surveys, transects, quadrats, and image metadata | `backend/app/api/surveys.py` |
| GeoJSON map data | `backend/app/api/maps.py` |
| DB session and settings | `backend/app/database.py`, `backend/app/config.py` |
| Web scanner and request client | `web/src/pages/Detection.tsx`, `web/src/api/detections.ts`, `web/src/api/client.ts` |
| Mobile capture and scan request | `mobile/app/capture.tsx`, `mobile/src/api/detections.ts` |
| Mobile local storage and sync | `mobile/src/db/`, `mobile/src/hooks/useOfflineSync.ts` |
