import { app } from './app.js';
import { clientOrigin, port } from './config.js';

const host = process.env.AFISHA_HOST || 'localhost';
export const server = app.listen(port, host, () => {
  console.log('Сервер API — http://' + host + ':' + server.address().port + '/api');
  console.log('Принимает запросы от клиента ' + clientOrigin);
});
