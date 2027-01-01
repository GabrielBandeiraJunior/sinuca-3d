CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, lower TEXT NOT NULL UNIQUE, salt TEXT, pass TEXT, backup TEXT, google TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user INTEGER NOT NULL, expires INTEGER NOT NULL);
-- pedido de login aberto pelo jogo: a janela de contas o autoriza, o jogo busca o resultado
CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, secret TEXT NOT NULL, code TEXT NOT NULL, user INTEGER, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tries (key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
