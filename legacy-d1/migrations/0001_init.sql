-- РЎС…РµРјР° Р±Р°Р·С‹ D1 РґР»СЏ СЃРµРјРµР№РЅРѕРіРѕ РґСЂРµРІР°.
-- Р РѕР»Рё: owner (РІР»Р°РґРµР»РµС†) > editor (СЂРµРґР°РєС‚РёСЂСѓРµС‚) > viewer (С‚РѕР»СЊРєРѕ СЃРјРѕС‚СЂРёС‚).
-- РџСЂР°РІР° РїСЂРѕРІРµСЂСЏСЋС‚СЃСЏ РІ Worker РґРѕ С‡С‚РµРЅРёСЏ Рё Р·Р°РїРёСЃРё, РїРѕСЌС‚РѕРјСѓ В«Р·СЂРёС‚РµР»СЊВ»
-- РЅРµ СЃРјРѕР¶РµС‚ РёР·РјРµРЅРёС‚СЊ РґР°РЅРЅС‹Рµ РґР°Р¶Рµ РїРѕРґРґРµР»Р°РІ Р·Р°РїСЂРѕСЃ РёР· Р±СЂР°СѓР·РµСЂР°.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL DEFAULT '',
  -- формат: pbkdf2$<итераций>$<соль>$<хэш>
  password      TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE trees (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT 'РЎРµРјРµР№РЅРѕРµ РґСЂРµРІРѕ',
  owner_id   TEXT NOT NULL REFERENCES users(id),
  -- РІРµСЂСЃРёСЏ СЃРѕРґРµСЂР¶РёРјРѕРіРѕ: Р·Р°С‰РёС‚Р° РѕС‚ РѕРґРЅРѕРІСЂРµРјРµРЅРЅРѕР№ РїСЂР°РІРєРё РґРІСѓС… Р»СЋРґРµР№
  version    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE tree_members (
  tree_id    TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (tree_id, user_id)
);

CREATE TABLE persons (
  id          TEXT NOT NULL,
  tree_id     TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  first       TEXT NOT NULL DEFAULT '',
  last        TEXT NOT NULL DEFAULT '',
  maiden      TEXT NOT NULL DEFAULT '',
  sex         TEXT NOT NULL DEFAULT 'm' CHECK (sex IN ('m', 'f')),
  birth       TEXT NOT NULL DEFAULT '',
  birth_place TEXT NOT NULL DEFAULT '',
  death       TEXT NOT NULL DEFAULT '',
  death_place TEXT NOT NULL DEFAULT '',
  bio         TEXT NOT NULL DEFAULT '',
  position    INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  -- id человека уникален внутри древа: разные семьи могут иметь свои «p1»
  PRIMARY KEY (tree_id, id)
);

CREATE INDEX persons_tree ON persons(tree_id);

-- РЎРІСЏР·Рё: kind='parent' вЂ” relative_id СЏРІР»СЏРµС‚СЃСЏ СЂРѕРґРёС‚РµР»РµРј person_id,
--          kind='spouse' вЂ” СЃСѓРїСЂСѓРіРё (РїРёС€СѓС‚СЃСЏ РІ РѕР±Рµ СЃС‚РѕСЂРѕРЅС‹).
CREATE TABLE relations (
  tree_id     TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  person_id   TEXT NOT NULL,
  relative_id TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('parent', 'spouse')),
  PRIMARY KEY (tree_id, person_id, relative_id, kind)
);

CREATE INDEX relations_tree ON relations(tree_id);

CREATE TABLE invites (
  token      TEXT PRIMARY KEY,
  tree_id    TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

CREATE INDEX invites_tree ON invites(tree_id);
