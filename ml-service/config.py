from dotenv import load_dotenv
import os
from pathlib import Path

env = os.getenv("ENVIRONMENT","development")
env_file = f".env.{env}"

load_dotenv(Path(__file__).resolve().parent / env_file)

print(f"[ENV] Running in {env} mode")
print(f"[ENV] DB: {os.getenv('DB_NAME')}")


MONGO_URI = os.getenv("MONGO_URI","mongodb://localhost:27017")
DB_NAME   = os.getenv("DB_NAME", "l_msme_operations")

if not MONGO_URI:
    raise ValueError("MONGODB ENVIRONMENT IS NOT SET")

COLLECTIONS = {
    "sales":   "productsaletransactions",
    "credit":  "credittransactions",
    "models":  "ml_models",          # stores trained model binaries
}