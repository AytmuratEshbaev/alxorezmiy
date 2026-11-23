-- Sertifikat berilgan sana, ISO 'YYYY-MM-DD' ('' = noma'lum, unda year ko'rsatiladi).
ALTER TABLE certificates ADD COLUMN issuedAt TEXT NOT NULL DEFAULT '';
