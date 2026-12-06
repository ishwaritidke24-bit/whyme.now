from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.candidates import router as candidates_router
from app.api.intelligence import router as intelligence_router
from app.config import settings


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        description="Evidence-first founder discovery and opportunity intelligence workspace.",
        version="0.2.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # SECURITY / PRIVACY WARNING:
    # Authentication is not implemented yet. Private uploaded CVs are stored outside static routes
    # and never served publicly, and personal candidate profiles/CVs must NOT be deployed to a
    # publicly accessible instance without access controls. Use synthetic fixtures for public demos.
    app.include_router(candidates_router)
    app.include_router(intelligence_router)

    @app.get("/api/health", tags=["Health"])
    def health_check() -> dict[str, str]:
        return {"status": "ok", "app": settings.app_name}

    return app


app = create_app()
