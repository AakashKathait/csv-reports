# CSV Reports

Upload a CSV, build an interactive Plotly chart, and see the Python that produced it. Export a PNG or SVG for a presentation, or save a PDF with the chart and its transformation steps.

[Run locally](#run-locally) · [Try a small dataset](#try-a-small-dataset) · [API](#api) · [Deploy](DEPLOY.md)

## Try a small dataset

Once the app is running, save these four rows as `sales.csv` and upload the file.

```csv
region,product,units
North,Tea,12
South,Tea,8
North,Coffee,5
South,Coffee,3
```

1. Check that the preview shows four rows and that `units` is numeric.
2. Open the chart builder. Choose a **bar** chart with `region` on X, `units` on Y and **sum** as the aggregation.
3. You should see **North 17** and **South 11**. Filter `product` to **Tea** and the totals should change to **12** and **8**.
4. Inspect the code steps. The filter should run before the grouping. Choose **Export → PDF** and select **Save as PDF** in the print dialog to keep both the figure and the code.

## How it works

```mermaid
flowchart LR
    Web["Next.js and TypeScript"] -->|Lookup or upload| API["FastAPI"]
    API -->|Save parsed CSV| Disk[("Parquet and metadata")]
    Web -->|Chart request| API
    API --> Builder["pandas and Plotly Express"]
    Disk -->|Read dataset| Builder
    Builder -->|Figure and Python steps| Web
```

- **Skip duplicate uploads.** On HTTPS or localhost, the [browser client](frontend/lib/api.ts) checks the file’s SHA-256 digest with the API. A cache hit returns the existing dataset and refreshes its expiry. The server also checks uploaded bytes.
- **Reuse the parsed data.** The [dataset service](backend/app/services/utils.py) stores the parsed table and metadata in private Vercel Blob in production or on disk locally. You can change a chart without uploading or parsing the CSV again.
- **Trace the result.** The [chart builder](backend/app/services/charts.py) returns the transformations alongside the figure. It supports bar, line, area, scatter, pie, histogram, box, violin and heatmap charts.
- **Limit browser work.** Large unaggregated plots use a reproducible sample of up to 100,000 rows. Check the reported steps for sampling before interpreting a chart. Each facet field can have at most 30 distinct values.

## Run locally

Use Docker for the Python API and Node.js 22 with npm for the web app. Run both blocks from the repository root in separate terminals.

**Terminal 1 · API**

```bash
docker build -t csv-reports-api ./backend
docker run --rm -p 127.0.0.1:8000:8000 csv-reports-api
```

Open [the health endpoint](http://localhost:8000/health) and look for `{"status":"ok"}`.

**Terminal 2 · Web app**

```bash
cd frontend
npm ci
cp -n .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). If you already have a local environment file, keep it and check that `NEXT_PUBLIC_API_URL` points to `http://localhost:8000`.

## API

See [interactive API docs](http://localhost:8000/docs) while the backend is running. The upload response includes the dataset `id` used in subsequent requests.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/datasets/lookup?sha256=<digest>` | Look up an existing upload by digest |
| POST | `/datasets` | Upload a CSV as multipart field `file` |
| GET | `/datasets/{id}/preview` | Preview 20 rows by default, up to 500 with `limit` |
| GET | `/datasets/{id}/columns` | Inspect column profiles and row count |
| POST | `/datasets/{id}/charts` | Return a Plotly figure, chart information and code steps |

The first chart in the example uses this [request body](backend/app/schemas/charts.py).

```json
{"chart_type":"bar","x":"region","y":"units","agg":"sum"}
```

## Data handling and deployment

**Use sample or non-sensitive files.** The API has no per-user access control. Anyone who can reach it and knows a dataset ID can request its data. Browser origin settings alone do not restrict access to the API.

The [defaults](backend/app/config.py) allow up to 20 MB per CSV and expire datasets after 24 hours. A repeat upload refreshes the timer. The hosted app splits large uploads into 4 MiB parts and checks the SHA-256 digest before parsing. It refuses expired reads immediately. A daily Vercel job removes expired blobs and abandoned parts. Local development uses disk storage with cleanup on startup and every 30 minutes.

[Open the demo](https://csv-reports-aakash.vercel.app/) · [Deployment guide](DEPLOY.md)
