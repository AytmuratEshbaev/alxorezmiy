-- O'quvchi sinfi: gradYear = 11-sinfni tugatadigan yil (o'quv yili oxiri, iyun); 0 = noma'lum.
-- classLetter = sinf harfi (A, B, C...). Joriy sinf = 11 - (gradYear - joriy o'quv yili oxiri), o'quv yili 1-sentabrdan boshlanadi.
ALTER TABLE certificates ADD COLUMN gradYear INTEGER NOT NULL DEFAULT 0;
ALTER TABLE certificates ADD COLUMN classLetter TEXT NOT NULL DEFAULT '';
