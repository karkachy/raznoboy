import { db } from './connection.js';

export function createAccount(name, email, hash) {
  return db
    .prepare(
      `INSERT INTO Accounts (Name,Email,PasswordHash) VALUES (?,?,?)
    ON CONFLICT(Email) DO NOTHING RETURNING Id AS id, Name AS name, 'viewer' AS role`,
    )
    .get(name, email, hash);
}
export function accountByEmail(email) {
  return db
    .prepare(`SELECT a.Id AS id, a.Name AS name, a.PasswordHash AS hash,
        COALESCE(r.Role,'viewer') AS role
      FROM Accounts a LEFT JOIN AccountRoles r ON r.AccountId=a.Id WHERE a.Email=?`)
    .get(email);
}
export function renameAccount(id, name) {
  return db.prepare(`UPDATE Accounts SET Name=? WHERE Id=? RETURNING Id AS id, Name AS name,
    COALESCE((SELECT Role FROM AccountRoles WHERE AccountId=Accounts.Id),'viewer') AS role`).get(name, id);
}

export function findManagedAccount(query) {
  const field = typeof query === 'number' ? 'a.Id' : 'a.Email';
  return db.prepare(`SELECT a.Id AS id, a.Name AS name, a.Email AS email, COALESCE(r.Role,'viewer') AS role
    FROM Accounts a LEFT JOIN AccountRoles r ON r.AccountId=a.Id WHERE ${field}=?`).get(query);
}

export function setArtistAccess(id, enabled) {
  return setAccountRole(id, enabled ? 'artist' : 'viewer', 'artist');
}

export function setAccountRole(id, role, removeRole = null) {
  if (role !== 'viewer') {
    db.prepare(`INSERT INTO AccountRoles (AccountId,Role)
      SELECT Id,? FROM Accounts WHERE Id=? ON CONFLICT(AccountId) DO NOTHING`).run(role, id);
  } else {
    db.prepare("DELETE FROM AccountRoles WHERE AccountId=? AND Role IN ('artist','support') AND (? IS NULL OR Role=?)")
      .run(id, removeRole, removeRole);
  }
  return findManagedAccount(id);
}

export function grantAdministrator(id) {
  db.prepare(`INSERT INTO AccountRoles (AccountId,Role) VALUES (?,'admin')
    ON CONFLICT(AccountId) DO UPDATE SET Role='admin'`).run(id);
}
