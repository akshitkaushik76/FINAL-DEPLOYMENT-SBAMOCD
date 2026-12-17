import os,sys 
import uvicorn

if not os.environ.get("ENVIRONMENT"):
    os.environ["ENVIRONMENT"] = "development"

sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))

if __name__ == "__main__":

    env = os.environ.get("ENVIRONMENT","development")

    port = int(os.environ.get("PORT",8000))
    reload = env == "development" 


    print(f"[RUN] environment = {env} port={port} reload = {reload}")
    uvicorn.run("main:app",host="0.0.0.0",port=port,reload=reload)