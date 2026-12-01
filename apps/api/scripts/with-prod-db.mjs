// Lance une commande sur la base de PRODUCTION (branche Neon « main »).
// Les URLs sont demandées à la CLI Neon à chaque lancement : rien n'est écrit
// sur le disque et `.env` (branche dev) reste intact. Les variables passées ici
// priment sur celles de `.env` (ConfigModule et dotenv ne les écrasent pas).
//
// Usage : node scripts/with-prod-db.mjs <commande…>
import { execSync, spawn } from 'node:child_process';

const BRANCH = 'main';
const command = process.argv.slice(2).join(' ');
if (!command) {
  console.error('Usage : node scripts/with-prod-db.mjs <commande…>');
  process.exit(1);
}

function connectionString(pooled) {
  // Par le shell, pour trouver neon.cmd sous Windows.
  const cmd = `neon connection-string ${BRANCH} --database-name neondb${pooled ? ' --pooled' : ''}`;
  return execSync(cmd, { encoding: 'utf8' }).trim();
}

let pooled;
let direct;
try {
  pooled = connectionString(true);
  direct = connectionString(false);
} catch {
  console.error(
    `Impossible d'obtenir l'URL de la branche Neon « ${BRANCH} » (CLI neon installée et connectée ?).`,
  );
  process.exit(1);
}

console.warn(
  '\x1b[41m\x1b[97m ⚠ BASE DE PRODUCTION (branche Neon main) \x1b[0m',
);

const child = spawn(command, {
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    DATABASE_URL: pooled,
    DATABASE_URL_UNPOOLED: direct,
    NEON_BRANCH: BRANCH,
  },
});
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
