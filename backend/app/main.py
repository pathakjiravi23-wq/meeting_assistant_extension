from fastapi import FastAPI
from app.api.websocket import router
from app.api import meetings  # ← add this import

app = FastAPI(title="Ai powered meeting analyzer")

app.include_router(meetings.router)  # ← add this line
app.include_router(router)


@app.get("/")
def root():
    return {"status": "Backend running"}
