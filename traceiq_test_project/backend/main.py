from fastapi import FastAPI
import psycopg2
import redis

app = FastAPI()

# Database connection details
DB_URL = "postgresql://admin:secret@postgres-db:5432/maindb"
REDIS_URL = "redis://redis-cache:6379/0"

@app.get("/v1/users/{user_id}")
def get_user(user_id: int):
    # Imagine we query the db and cache here
    return {"id": user_id, "name": "Test User"}
