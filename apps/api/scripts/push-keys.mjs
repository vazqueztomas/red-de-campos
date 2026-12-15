// Genera un par de claves VAPID para los avisos push: `pnpm --filter api push:keys`.
// Se cargan como VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (la pública también la entrega la API).
import { createRequire } from 'node:module';

const webpush = createRequire(import.meta.url)('web-push');

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
