-- Run once by the PostgreSQL image on an empty volume.
\getenv app_password SWEETY_DB_PASSWORD
CREATE ROLE sweety_app LOGIN PASSWORD :'app_password';
ALTER DATABASE sweety_db OWNER TO sweety_app;
