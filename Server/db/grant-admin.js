import { accountByEmail, grantAdministrator } from './accounts.js';
import { initializeDatabase } from './seed.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Укажите почту зарегистрированного аккаунта.');
  process.exitCode = 1;
} else {
  initializeDatabase();
  const account = accountByEmail(email);
  if (account) {
    grantAdministrator(account.id);
    console.log('Роль администратора назначена.');
  } else {
    console.error('Аккаунт не найден. Сначала зарегистрируйтесь.');
    process.exitCode = 1;
  }
}
