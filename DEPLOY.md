# Deploying CSV Reports

## Production on Vercel

Import this repository as two projects. Both deploy from `main`. No external keep-alive job is required.

1. **API** — Choose the FastAPI preset and `backend/` root. Connect a dedicated **private** Blob store in the function region. Give the API access via the Vercel storage integration. Keep all storage credentials server-side. Use separate stores for untrusted previews or disable their access to production data.
2. **Origins** — Set `CORS_ORIGINS` on the API to the comma-separated list of allowed frontend origins without trailing slashes. The primary site is `https://csv-reports-aakash.vercel.app`. Keep the previous origin in the allowlist while older links are still in use.
3. **Cleanup** — Set a high-entropy `CRON_SECRET` for API production. The daily job in `backend/vercel.json` calls `/internal/cleanup` with a bearer token. It removes expired data and incomplete uploads older than an hour. The default access period is 24 hours from upload or reuse. Physical deletion follows at the next successful sweep. Direct access without authorization should return 403.
4. **Web** — Choose the Next.js preset and `frontend/` root. Set `NEXT_PUBLIC_API_URL` to the API origin and `NEXT_PUBLIC_CHUNK_UPLOADS=true`, then build. The primary deployment uses `/report-api` as a same-origin prefix. Its Vercel project rewrite maps `^/report-api/(datasets(?:/.*)?)$` to `https://csv-reports-api-aakash.vercel.app/$1`. The original demo uses the same API directly. Use the origin option for new deployments.
5. **Verify** — Open `/health`, upload a sample CSV, preview it and generate a chart. Repeat with a file over 4.5 MB to exercise multiple requests. Upload the same file again to check reuse. Export a PDF and confirm it includes the chart and Python steps.

Uploads are for non-sensitive sample data. The store is private, but the application allows anyone with a dataset link to read that dataset. During migration, files from the old host must be uploaded again. No existing uploads are copied.

The API tests use a mock store. Install the API requirements, then run `python -m unittest discover tests` from `backend/`.

## Optional single-instance Docker deployment

The following instructions apply only to the legacy disk-backed setup. Use its API URL and turn off chunk uploads for that setup.

## 1. Put the code on GitHub

Create an empty GitHub repository, then from the project root:

```bash
git add .
git commit -m "Prepare for deployment"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

Before pushing, check `git status` doesn't list `backend/data/` (uploaded datasets) or any
`.env` file. The `.gitignore` files exclude them.

## 2. Deploy the backend on Render

1. In Render, choose **New → Blueprint** and pick the repository. Render reads `render.yaml`.
2. When asked for `CORS_ORIGINS`, enter `http://localhost:3000` for now. You'll replace it
   with the Vercel URL in step 4.
3. Create the Blueprint. The first build takes a few minutes.
4. Copy the service URL, e.g. `https://csv-reports-api.onrender.com`, and open
   `<url>/health` in a browser. It should show `{"status":"ok"}`.

## 3. Deploy the frontend on Vercel

1. In Vercel, choose **Add New → Project** and import the same repository.
2. Set **Root Directory** to `frontend`. Vercel detects Next.js.
3. Under **Environment Variables**, add `NEXT_PUBLIC_API_URL` = your Render URL from step 2,
   with no trailing slash.
4. Deploy, then copy the site URL, e.g. `https://csv-reports-aakash.vercel.app`.

`NEXT_PUBLIC_API_URL` is baked in when the site builds. If you change it later, redeploy
the frontend.

## 4. Allow the frontend to call the backend

In Render, open the service → **Environment**, and set:

- `CORS_ORIGINS` = your Vercel URL, e.g. `https://csv-reports-aakash.vercel.app` (comma-separate
  several, with no trailing slashes).
- Optional, so Vercel preview deployments work too: add `CORS_ORIGIN_REGEX` =
  `https://<vercel-project-name>-[a-z0-9-]+-<vercel-team-slug>\.vercel\.app`. Ending with your
  team slug matches only your own previews, not other people's projects with similar names.
  This deployment uses `https://csv-reports-[a-z0-9-]+-aakash-1330\.vercel\.app`.

Save; Render redeploys the backend.

## 5. Check it works

Open the Vercel site, upload a CSV, open the chart builder, and change a few options.
If the upload fails, open the browser's developer console:

- **"CORS" error:** `CORS_ORIGINS` on Render doesn't exactly match the site's address
  (check `https`, no trailing slash).
- **Request to `localhost:8000`:** `NEXT_PUBLIC_API_URL` wasn't set when Vercel built
  the site. Set it and redeploy.
- **Slow first request:** the backend was asleep. Check whether the host has scaled to zero.

## Backend settings

Set these in Render under **Environment**:

| Variable | Default | What it does |
|---|---|---|
| `CORS_ORIGINS` | `http://localhost:3000` | Sites allowed to call the API, comma-separated |
| `CORS_ORIGIN_REGEX` | none | Pattern for extra allowed sites, e.g. Vercel previews |
| `DATASET_TTL_HOURS` | `24` | How long an upload is kept. Uploading the same file again restarts the clock |
| `MAX_UPLOAD_MB` | `20` | Largest CSV accepted |

## Things to know

- **Uploads are temporary.** Each dataset is deleted `DATASET_TTL_HOURS` after its last
  upload. A restart or redeploy on Render wipes all uploads early, since the free plan's
  disk isn't permanent. People then see a message asking them to upload again, so avoid
  deploying while teammates are in the middle of a session.
- **There's no login.** Anyone with the site's URL can upload files. Share the link only
  with your team, and don't upload sensitive data.
- **Free plan limits.** Render's free instance has 512 MB of memory, which is why uploads
  are capped. Vercel's free (Hobby) plan is for personal, non-commercial use, so check
  whether your team's use needs Vercel Pro.

## Running it locally

```bash
# Backend (from backend/)
pip install -r requirements.txt
uvicorn app.main:app --reload

# Frontend (from frontend/), in a second terminal
cp .env.example .env.local
npm install
npm run dev
```

Or run the backend exactly as Render does:

```bash
docker build -t csv-reports-api backend
docker run -p 8000:8000 csv-reports-api
```
