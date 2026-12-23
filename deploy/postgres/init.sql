-- Birinchi ishga tushishda (bo'sh pgdata) POSTGRES_DB ichida bajariladi (docker-entrypoint-initdb.d).
-- Trigram qidiruv (1.13.2). Migratsiya ham `CREATE EXTENSION IF NOT EXISTS` qiladi.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
