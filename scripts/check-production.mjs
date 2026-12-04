// Pre-deploy check of the production configuration (read-only).
//   npm run check:prod            → checks the environment variables (from the shell, .env.production(.local), .env.local)
//   npm run check:prod -- --live  → also asks Supabase whether the migrations are applied and the photo bucket is private
// Never prints secret values.
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

nextEnv.loadEnvConfig(process.cwd(), false);
const env = process.env;
const live = process.argv.includes("--live");
const problems = [];
const warnings = [];
const okLines = [];
const has = (k) => Boolean(env[k] && env[k].trim());

const url = env.SUPABASE_URL;
if (!has("SUPABASE_URL") || !has("SUPABASE_SERVICE_ROLE_KEY")) {
  problems.push("SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY sono obbligatorie: senza, l'app usa i dati demo (non conservati su Vercel).");
} else {
  try {
    if (new URL(url).protocol !== "https:") problems.push("SUPABASE_URL deve iniziare con https://");
    else okLines.push("Supabase configurato");
  } catch {
    problems.push("SUPABASE_URL non è un indirizzo valido");
  }
}
for (const [k, v] of Object.entries(env)) {
  if (!k.startsWith("NEXT_PUBLIC_") || !v) continue;
  if (v === env.SUPABASE_SERVICE_ROLE_KEY || v === env.AUTH_SECRET || v === env.COACH_PASSWORD || /service_role|secret|password/i.test(k))
    problems.push(`${k}: un valore segreto non deve mai avere il prefisso NEXT_PUBLIC_ (verrebbe inviato al browser).`);
}

const supabaseAuth = has("SUPABASE_URL") && (has("SUPABASE_ANON_KEY") || has("SUPABASE_PUBLISHABLE_KEY"));
if (supabaseAuth) {
  okLines.push("Accesso con Supabase Auth (un account per coach, RLS attiva)");
  if (!has("COACH_EMAIL")) warnings.push("COACH_EMAIL non impostata: nessun account diventerà amministratore in automatico.");
  if (!has("SITE_URL")) problems.push("SITE_URL obbligatoria con Supabase Auth (indirizzo pubblico per i link di accesso e OAuth).");
  else if (!/^https:\/\//.test(env.SITE_URL)) problems.push("SITE_URL deve iniziare con https://");
} else {
  okLines.push("Accesso locale (un solo studio, COACH_EMAIL + COACH_PASSWORD)");
  if (!has("COACH_EMAIL") || !has("COACH_PASSWORD")) problems.push("Senza Supabase Auth servono COACH_EMAIL e COACH_PASSWORD.");
  else if (env.COACH_PASSWORD.length < 12) problems.push("COACH_PASSWORD troppo corta: usa almeno 12 caratteri.");
  if (!has("AUTH_SECRET") || env.AUTH_SECRET.length < 32) problems.push("AUTH_SECRET obbligatoria (almeno 32 caratteri casuali, es. `openssl rand -hex 32`).");
}
if (has("DEMO_DATA_DIR")) warnings.push("DEMO_DATA_DIR è impostata: in produzione non serve.");
if (env.ENABLE_ENGLISH === "true") warnings.push("ENABLE_ENGLISH=true: l'app mostrerà anche l'inglese.");

if (live && has("SUPABASE_URL") && has("SUPABASE_SERVICE_ROLE_KEY")) {
  const sb = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async (name) => !(await sb.rpc(name)).error;
  if (await rpc("tonia_schema_version")) okLines.push("Migrazione 20261204000000_tonia.sql applicata");
  else problems.push("Manca la migrazione supabase/migrations/20261204000000_tonia.sql");
  if (await rpc("tonia_security_version")) okLines.push("Migrazione 20261205000000_security_hardening.sql applicata");
  else problems.push("Manca la migrazione supabase/migrations/20261205000000_security_hardening.sql (foto private, controllo dei riferimenti)");
  const bucket = await sb.storage.getBucket("media");
  if (bucket.error) problems.push(`Bucket "media" non trovato: ${bucket.error.message}`);
  else if (bucket.data.public) problems.push('Il bucket "media" è ancora pubblico: applica la migrazione di sicurezza.');
  else okLines.push('Bucket "media" privato');
  const { count, error } = await sb.from("exercises").select("id", { count: "exact", head: true }).is("coach_id", null);
  if (error) problems.push(`Lettura tabella exercises non riuscita: ${error.message}`);
  else if (!count) warnings.push("Libreria esercizi vuota: esegui supabase/seed.sql.");
  else okLines.push(`Libreria iniziale presente (${count} esercizi)`);
} else if (live) {
  problems.push("--live richiede SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
}

for (const l of okLines) console.log(`✓ ${l}`);
for (const l of warnings) console.log(`! ${l}`);
for (const l of problems) console.log(`✗ ${l}`);
console.log(problems.length ? `\n${problems.length} problemi da risolvere prima della pubblicazione.` : "\nConfigurazione pronta per la produzione.");
process.exit(problems.length ? 1 : 0);
