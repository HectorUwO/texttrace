@echo off
rem Inicia el servicio de TextTrace en http://127.0.0.1:8766
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r requirements.txt
)
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8766 --no-server-header %*
