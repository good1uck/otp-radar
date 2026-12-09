-- V1 Anonymous Delivery Rate Telemetry Schema (Zero PII)
-- Never stores API keys, IPs, phone numbers, raw SMS text, or OTP codes.
CREATE TABLE IF NOT EXISTS telemetry_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  service TEXT NOT NULL,
  country TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'TIMEOUT', 'CANCELED', 'NO_NUMBERS')),
  latency_sec INTEGER NOT NULL DEFAULT 0,
  price_usd REAL NOT NULL DEFAULT 0,
  ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_telemetry_lookup
  ON telemetry_events (service, country, ts);
