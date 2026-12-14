CREATE TABLE documents(
 id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK(kind IN ('document','job')),
 origin TEXT UNIQUE NOT NULL, digest TEXT NOT NULL, title TEXT NOT NULL, source TEXT NOT NULL,
 url TEXT, text TEXT NOT NULL, updated TEXT NOT NULL, chunks INTEGER NOT NULL,
 remote INTEGER NOT NULL, worldwide INTEGER NOT NULL, salary TEXT NOT NULL, category TEXT NOT NULL, company TEXT NOT NULL
) STRICT;
CREATE INDEX doc_kind ON documents(kind,worldwide,remote);
CREATE TABLE pieces(
 id INTEGER PRIMARY KEY AUTOINCREMENT, doc INTEGER NOT NULL REFERENCES documents ON DELETE CASCADE,
 section INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, input TEXT,
 UNIQUE(doc,section)
) STRICT;
CREATE INDEX embedding_queue ON pieces(id) WHERE input IS NOT NULL;
CREATE VIRTUAL TABLE terms USING fts5(title, body, content=pieces, content_rowid=id,
 tokenize="unicode61 remove_diacritics 2 tokenchars '+#'");
CREATE TRIGGER insert_terms AFTER INSERT ON pieces BEGIN
 INSERT INTO terms(rowid,title,body) VALUES(new.id,new.title,new.body);
END;
CREATE TRIGGER delete_terms AFTER DELETE ON pieces BEGIN
 INSERT INTO terms(terms,rowid,title,body) VALUES('delete',old.id,old.title,old.body);
END;
CREATE TABLE vectors(piece INTEGER PRIMARY KEY REFERENCES pieces ON DELETE CASCADE, model TEXT NOT NULL, embedding BLOB NOT NULL) STRICT;
CREATE TABLE state(key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE chats(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, updated TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE messages(
 id INTEGER PRIMARY KEY AUTOINCREMENT, chat INTEGER NOT NULL REFERENCES chats ON DELETE CASCADE,
 role TEXT NOT NULL CHECK(role IN ('user','assistant')), text TEXT NOT NULL, at TEXT NOT NULL, scope TEXT NOT NULL,
 localOnly INTEGER NOT NULL, provider TEXT, elapsedMs INTEGER, sources TEXT
) STRICT;
CREATE INDEX thread_order ON messages(chat,id);
PRAGMA user_version=1;
