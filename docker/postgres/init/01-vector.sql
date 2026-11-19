-- Bootstrap once when the PostgreSQL volume is initialized.
-- Migrations must also account for databases created after initial setup.
CREATE EXTENSION IF NOT EXISTS vector;
