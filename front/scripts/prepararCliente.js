import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function slugDeEnvLocal() {
  const archivo = resolve(raiz, '.env.local');
  if (!existsSync(archivo)) return null;
  const m = readFileSync(archivo, 'utf8').match(/^VITE_EMPRESA_SLUG\s*=\s*(.+)$/m);
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
}

const delEntorno = process.env.VITE_EMPRESA_SLUG || slugDeEnvLocal();
const slug = process.argv[2] || delEntorno;

if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
  console.error('ERROR: no se encontró el cliente. Usa: npm run dev:cleanpapos');
  process.exit(1);
}

if (process.argv[2] && delEntorno && process.argv[2] !== delEntorno) {
  console.warn(
    `AVISO: pediste "${slug}" pero VITE_EMPRESA_SLUG es "${delEntorno}". Cambia .env.local para que coincidan.`
  );
}

const carpetaCliente = resolve(raiz, 'clientes', slug);
if (!existsSync(carpetaCliente)) {
  console.error(`ERROR: no existe la carpeta front/clientes/${slug}`);
  process.exit(1);
}

for (const f of ['manifest.webmanifest', 'icono-192.png', 'icono-512.png']) {
  if (!existsSync(resolve(carpetaCliente, f))) {
    console.error(`ERROR: falta front/clientes/${slug}/${f}`);
    process.exit(1);
  }
}

const destino = resolve(raiz, 'public');
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });

const comun = resolve(raiz, 'clientes', '_comun');
if (existsSync(comun)) cpSync(comun, destino, { recursive: true });
cpSync(carpetaCliente, destino, { recursive: true });

console.log(`Cliente "${slug}" listo en front/public`);