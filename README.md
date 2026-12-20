# ProductLens AI
Windows PowerShell setup (Python 3.11+ recommended):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
notepad .env
```
Set your keys from https://app.tavily.com/ and https://aistudio.google.com/apikey . Keep .env private. Set GEMINI_MODEL to a model available to your key if the default is unavailable.

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8001
```
Open http://127.0.0.1:8001/ . Each uncached analysis uses two basic Tavily searches and one Gemini request. Results cached in memory for one hour. No local scraping. URL input is searched as text; direct page access is not guaranteed. Scores are AI assessments, not verified customer ratings. Image upload is not included in this version. Local single-user prototype only; do not expose publicly without authentication and rate limiting. API usage may incur costs depending on plan. Live API calls have not been tested.
