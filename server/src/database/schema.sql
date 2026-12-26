CREATE TABLE IF NOT EXISTS users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL CHECK (name ~ '[^[:space:]]'),
    email TEXT NOT NULL CHECK (email ~ '[^[:space:]]'),
    password_hash TEXT NOT NULL CHECK (password_hash ~ '[^[:space:]]'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Preserve the original spelling while rejecting emails that differ only by case.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (LOWER(email));

-- The browser holds the session token. PostgreSQL stores only its digest.
CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash BYTEA PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS user_sessions_expiry_idx ON user_sessions (expires_at);

CREATE TABLE IF NOT EXISTS glucose_readings (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    reading_date DATE NOT NULL,
    time_slot VARCHAR NOT NULL CHECK (time_slot IN (
        'morning_fasting',
        'after_breakfast',
        'after_lunch',
        'after_dinner'
    )),
    glucose_value INTEGER NOT NULL CHECK (glucose_value BETWEEN 40 AND 600),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_date_slot UNIQUE (user_id, reading_date, time_slot)
);

CREATE OR REPLACE FUNCTION sweety_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER users_set_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION sweety_set_updated_at();

CREATE OR REPLACE TRIGGER glucose_readings_set_updated_at
BEFORE UPDATE ON glucose_readings
FOR EACH ROW EXECUTE FUNCTION sweety_set_updated_at();

-- Only the database administrator can grant the doctor role and assign patients.
CREATE TABLE IF NOT EXISTS doctors (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS doctor_patients (
    doctor_id INTEGER NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
    patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (doctor_id, patient_id),
    CHECK (doctor_id <> patient_id)
);

-- Changing the revision in the same transaction as the reading protects against
-- a failed Redis eviction, a late cache fill or a write made outside the API.
CREATE TABLE IF NOT EXISTS report_versions (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    revision UUID NOT NULL DEFAULT gen_random_uuid()
);

INSERT INTO report_versions (user_id)
SELECT DISTINCT user_id FROM glucose_readings
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION sweety_refresh_report_version()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.user_id <> NEW.user_id) THEN
        UPDATE report_versions SET revision = gen_random_uuid() WHERE user_id = OLD.user_id;
    END IF;
    IF TG_OP <> 'DELETE' THEN
        INSERT INTO report_versions (user_id) VALUES (NEW.user_id)
        ON CONFLICT (user_id) DO UPDATE SET revision = gen_random_uuid();
    END IF;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER refresh_report_version
AFTER INSERT OR UPDATE OR DELETE ON glucose_readings
FOR EACH ROW EXECUTE FUNCTION sweety_refresh_report_version();
