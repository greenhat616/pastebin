-- One slot per curated city. A null forecast is a short in-flight lease.
CREATE TABLE "weather_daily_cache" (
    "city_id" TEXT PRIMARY KEY,
    "cache_key" TEXT NOT NULL,
    "forecast" JSONB,
    "expires_at" TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE "weather_monthly_usage" (
    "month" TEXT PRIMARY KEY,
    "requests" INTEGER NOT NULL
);
