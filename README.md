# Pink Clover Fashion Shop Analytics

A separated full-stack application for fashion sales dashboards, product management, transaction recording, product analysis, trend prediction, stock recommendations, and discount opportunities:

- **Backend (`backend/`)**: FastAPI + Motor (MongoDB) + PyJWT cookie authentication
- **Frontend (`frontend/`)**: React + Vite + TypeScript + Tailwind CSS + Chart.js

---

## Project structure

```text
backend/
  app/                  FastAPI application, routes, services, and MongoDB access
  app/scripts/          CSV-to-MongoDB importer
  tests/                Python unit tests
  .env                  Local configuration and secrets (not committed)
  .env.example          Environment template
  requirements.txt      Python dependencies
frontend/
  src/
    api/                Typed fetch client with cookie credentials
    components/         Shared layout, Chart.js canvas, pagination, and modals
    context/            Auth session context
    pages/              All 9 Pink Clover views
    types/              TypeScript API models
    utils/              Formatters and filter constants
  index.html
  package.json
  vite.config.ts        Vite config with /api dev proxy to FastAPI
RECOMMENDATION_COLUMNS.md
```

---

## 1. Prerequisites

- Python 3.11 or 3.12
- Node.js 18+ and npm
- MongoDB Community Server, or a MongoDB Atlas cluster

---

## 2. Backend Setup (`backend/`)

Open a PowerShell terminal inside `backend/`:

```powershell
cd backend
```

### Create and activate a virtual environment (Windows PowerShell)

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

If PowerShell blocks activation, allow scripts for the current terminal only:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

### Install Python dependencies

```powershell
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

### Configure environment variables

Copy `.env.example` to `.env` if `.env` does not already exist, and set your MongoDB URI, admin login credentials, JWT secret, and allowed CORS origins (`http://localhost:5173,http://127.0.0.1:5173`).

Generate a random JWT secret with Python:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

### Import data (optional)

```powershell
python -m app.scripts.import_csv_to_mongo `
  --inventory "C:\path\to\inventory.csv" `
  --transactions "C:\path\to\transactions.csv" `
  --stock-movements "C:\path\to\stock_movements.csv" `
  --trends "C:\path\to\product_trends.csv"
```

### Run the FastAPI backend

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI API docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
Health check: [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

---

## 3. Frontend Setup (`frontend/`)

Open a second PowerShell terminal inside `frontend/`:

```powershell
cd frontend
npm install
npm run dev
```

Vite serves the React app at [http://localhost:5173](http://localhost:5173) and proxies `/api/*` requests to `http://127.0.0.1:8000`.

To point the frontend at a different API origin instead of the Vite proxy, copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_BASE_URL` or `VITE_API_PROXY_TARGET`.

---

## 4. Run with Docker Compose

Make sure `backend/.env` exists, then build and start both containers from the project root:

```powershell
docker compose up -d --build
```

- Frontend (Nginx + React SPA): [http://localhost:3000](http://localhost:3000)
- Backend API & docs: [http://localhost:8000/docs](http://localhost:8000/docs)

Stop and remove the containers:

```powershell
docker compose down
```

---

## 5. Available Routes

- Login: `/login`
- Dashboard: `/`
- Manage Product: `/manage-products`
- Add Product: `/add-product`
- Edit Product: `/edit-product/:productId`
- Add Transaction: `/add-transaction`
- Transaction History: `/transactions`
- Product Analysis: `/product-analysis`
- Prediction & Trends: `/prediction-trends`
- Recommendations: `/recommendations`

---

## 6. Verification Commands

### Backend

```powershell
cd backend
python -m compileall -q app
python -m pytest -q tests/test_recommendation_mongodb.py tests/test_products_route.py tests/test_transactions_route.py
```

### Frontend

```powershell
cd frontend
npm run build
```

---

## Additional documentation

- [Recommendation table column guide](RECOMMENDATION_COLUMNS.md) — definitions, formulas, interpretation, and a worked refill example for all 12 recommendation columns.
