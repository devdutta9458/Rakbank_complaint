# RAKBANK Complaint Analyzer

AI-powered operations intelligence platform for analyzing unstructured customer complaints.

## Quick Start

### Backend
```bash
cd backend
pip install -r requirements.txt
cp .env.example .env  # Add your Anthropic API key
python main.py        # Runs on http://localhost:8000
```

**Demo mode:** If no API key is set, the system uses a built-in heuristic analyzer that provides realistic results without calling the LLM.

### Frontend
```bash
cd frontend
npm install
npm run dev           # Runs on http://localhost:5173
```

The Vite dev server proxies `/api` requests to the FastAPI backend automatically.

### Sample Data
A `sample_complaints.csv` with 50 realistic RAKBANK complaints is included for testing.

## Architecture

```
/backend
  main.py                 # FastAPI app — upload, status polling, analytics, complaints endpoints
  services/
    llm.py                # Anthropic/Bedrock LLM client wrapper
    parser.py             # File ingestion + analytics aggregation engine

/frontend
  src/
    App.jsx               # Root SPA with 3-tab layout
    components/
      ExecutiveInsights    # KPI cards, area chart, donut chart, emerging clusters
      DeepDiveExplorer     # Filterable table + detail drawer
      UploadConfig         # Drag-and-drop upload with processing pipeline UI
```

## LLM Provider Swap
Set `LLM_PROVIDER=bedrock` in `.env` to switch from direct Anthropic SDK to AWS Bedrock. Both use `claude-3-5-sonnet`.
