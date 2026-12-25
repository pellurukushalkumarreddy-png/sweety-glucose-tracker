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
