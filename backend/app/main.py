from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.candidates import router as candidates_router
from app.api.intelligence import router as intelligence_router
from app.config import settings
from app.database import init_db


def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        init_db()
        yield

    app = FastAPI(
        title=settings.app_name,
        description="Evidence-first founder discovery and opportunity intelligence workspace.",
        version="0.2.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )

    # SECURITY / PRIVACY WARNING:
    # Authentication is not implemented yet. Private uploaded CVs are stored outside static routes
    # and never served publicly, and personal candidate profiles/CVs must NOT be deployed to a
    # publicly accessible instance without access controls. Set SYNTHETIC_DEMO_ONLY=true for any
    # unauthenticated public demo deployment.
    app.include_router(candidates_router)
    app.include_router(intelligence_router)

    @app.get("/api/health", tags=["Health"])
    def health_check() -> dict[str, object]:
        return {
            "status": "ok",
            "app": settings.app_name,
            "synthetic_demo_only": settings.synthetic_demo_only,
        }

    return app


app = create_app()
