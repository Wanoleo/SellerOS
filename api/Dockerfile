FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY api /app/api
RUN python -m pip install --no-cache-dir -c api/requirements.lock './api[firebase]' \
    && useradd --create-home --uid 10001 selleros
USER 10001
EXPOSE 8080
CMD ["python", "-m", "uvicorn", "api.production:create_production_app", "--factory", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--no-proxy-headers"]
