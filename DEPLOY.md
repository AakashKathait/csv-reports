# Deploying Custom Reports

The app has two parts, hosted separately:

| Part | Folder | Host | What it does |
|---|---|---|---|
| Frontend | `frontend/` | Vercel | The Next.js site people open in the browser |
| Backend | `backend/` | Render (free plan, Docker) | The FastAPI + pandas + plotly API that reads CSVs and builds charts |

The browser talks to the backend directly, so the frontend needs the backend's URL
(`NEXT_PUBLIC_API_URL`), and the backend needs to allow the frontend's URL (`CORS_ORIGINS`).

You need accounts on GitHub, [Render](https://render.com), [Vercel](https://vercel.com)
and [cron-job.org](https://cron-job.org) (for keeping the backend awake).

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
4. Deploy, then copy the site URL, e.g. `https://csv-reports.vercel.app`.

`NEXT_PUBLIC_API_URL` is baked in when the site builds. If you change it later, redeploy
the frontend.

## 4. Allow the frontend to call the backend

In Render, open the service → **Environment**, and set:

- `CORS_ORIGINS` = your Vercel URL, e.g. `https://csv-reports.vercel.app` (comma-separate
  several, with no trailing slashes).
- Optional, so Vercel preview deployments work too: add `CORS_ORIGIN_REGEX` =
  `https://<vercel-project-name>-[a-z0-9-]+-<vercel-team-slug>\.vercel\.app`. Ending with your
  team slug matches only your own previews, not other people's projects with similar names.
  This deployment uses `https://csv-reports-[a-z0-9-]+-aakash-1330\.vercel\.app`.

Save; Render redeploys the backend.

## 5. Keep the backend awake

Render's free plan sleeps after 15 minutes without requests, and waking takes 30–60 seconds.
In cron-job.org, create a job that sends `GET <render-url>/health` **every 10 minutes**
(15 is too close to the sleep timer). This also keeps the expired-upload cleanup running.

## 6. Check it works

Open the Vercel site, upload a CSV, open the chart builder, and change a few options.
If the upload fails, open the browser's developer console:

- **"CORS" error:** `CORS_ORIGINS` on Render doesn't exactly match the site's address
  (check `https`, no trailing slash).
- **Request to `localhost:8000`:** `NEXT_PUBLIC_API_URL` wasn't set when Vercel built
  the site. Set it and redeploy.
- **Slow first request:** the backend was asleep. Check the cron job.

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
