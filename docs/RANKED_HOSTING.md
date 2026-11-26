# Deploy the ranked worker and browser

Hermes runs on Vercel with its ranked worker on Fly and its queue and sessions in a private Supabase schema. Use this guide to repeat the deployment or verify a new release. [Production frontend](https://playhermes.vercel.app) · [Fly app](https://fly.io/apps/buoyant-wind-745) · [Supabase project](https://supabase.com/dashboard/project/yrweqiifgwgigvgbswsg) · [Sepolia deployment record](../packages/contracts/deployment.ranked.sepolia.json)

## Deployment settings

| Input                    | What to configure                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase worker login    | The dedicated `hermes_ranked_worker` connection is configured as `RANKED_DATABASE_URL` in the ignored `.env` and Fly runtime secrets.             |
| Supabase CA certificate  | The validated `apps/prod-ca-2021.crt` is configured as `SUPABASE_CA_FILE`. Get a replacement CA from **Database → Settings → SSL Configuration**. |
| Vercel production origin | `RANKED_ORIGIN` is `https://playhermes.vercel.app`. Use the exact HTTPS origin without a path or trailing slash.                                  |
| Vercel deployment access | The workspace is linked to `0xelegant/hermes`. Authorized operators can deploy with Vercel CLI from a clean frontend working copy.                |

Keep the database password and connection string in the deployment environment. The Sepolia RPC, ranked contract address, and both service signer keys are already configured locally.

## 1. Configure the Supabase login

The `hermes_ranked` schema and `hermes_ranked_worker` role already exist in the selected project. Migration `20261120065301_create_hermes_ranked_worker_schema` applied the [bootstrap SQL](../apps/worker/deploy/supabase.sql) and the API roles were verified to lack access. The worker creates its tables in this schema on first startup.

1. For a fresh worker login, set its first password interactively with `\password hermes_ranked_worker` from an admin `psql` session.
2. In Supabase **Connect**, copy the direct connection or the shared **Session pooler** connection on port 5432. Keep the dashboard's host, port, and database name. For the direct endpoint, use `hermes_ranked_worker` as the username. For the session pooler, use `hermes_ranked_worker.yrweqiifgwgigvgbswsg`. URL-encode the password in the connection string. Queue locks are scoped to PostgreSQL transactions so a restart can recover jobs on a pooled backend. [Connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
3. Set `RANKED_DATABASE_URL` and `SUPABASE_CA_FILE`. The Fly staging command below adds `sslmode=verify-full` and the in-container CA path to the connection URL. [Supabase TLS](https://supabase.com/docs/guides/platform/ssl-enforcement)

## 2. Deploy the Fly worker

From the repository root, run this after the settings above are available. The script sends only the worker's required settings to Fly over stdin. Fly mounts the CA at `/app/supabase-ca.crt`. [Fly secrets import](https://docs.fly.io/flyctl/cmd/fly_secrets_import) · [Fly configuration](../fly.toml)

```bash
set -o pipefail
node --env-file=.env --input-type=module <<'JS' | fly secrets import --stage --app buoyant-wind-745
import { readFileSync } from "node:fs";

const keys = [
  "RANKED_CONTRACT_ADDRESS",
  "RANKED_SEPOLIA_RPC_URL",
  "RANKED_RELAYER_KEY",
  "RANKED_SCORE_SUBMITTER_KEY",
  "RANKED_DATABASE_URL",
  "RANKED_ORIGIN",
  "SUPABASE_CA_FILE",
];
for (const key of keys) {
  if (!process.env[key] || /[\r\n]/.test(process.env[key]))
    throw new Error(`Missing or invalid ${key}`);
}
const origin = URL.parse(process.env.RANKED_ORIGIN);
if (!origin || origin.protocol !== "https:" || origin.origin !== process.env.RANKED_ORIGIN)
  throw new Error("Set RANKED_ORIGIN to the exact production HTTPS origin.");
const database = URL.parse(process.env.RANKED_DATABASE_URL);
if (!database || !["postgres:", "postgresql:"].includes(database.protocol) ||
    !["hermes_ranked_worker", "hermes_ranked_worker.yrweqiifgwgigvgbswsg"].includes(database.username) ||
    database.port !== "5432" || !database.password)
  throw new Error("Use the dedicated Supabase worker connection on port 5432.");
database.searchParams.set("sslmode", "verify-full");
database.searchParams.set("sslrootcert", "/app/supabase-ca.crt");
const ca = readFileSync(process.env.SUPABASE_CA_FILE);
if (!ca.includes("-----BEGIN CERTIFICATE-----"))
  throw new Error("SUPABASE_CA_FILE must point to the project CA certificate.");

const secrets = Object.fromEntries(keys.slice(0, -1).map(key => [key, process.env[key]]));
secrets.RANKED_DATABASE_URL = database.toString();
secrets.RANKED_DATABASE_CA = ca.toString("base64");
process.stdout.write(Object.entries(secrets).map(([key, value]) => `${key}=${value}\n`).join(""));
JS
```

Deploy the staged digest if the worker sources are unchanged since that build. A new worker build uses the same Fly command without the `--image` argument.

```bash
fly deploy --app buoyant-wind-745 --ha=false \
  --image 'registry.fly.io/buoyant-wind-745@sha256:3adef5d1b9e3ea5543509359bc683db3ea4cf4e09366163b93e7f5dc67662a75'
fly checks list --app buoyant-wind-745
curl -fsS https://buoyant-wind-745.fly.dev/healthz
```

The Fly health check must pass and `/healthz` must return `{"status":"ok"}` before routing production ranked traffic to it.

## 3. Deploy the Vercel frontend

Use the repository root as the Vercel project directory and choose Node 24. Add these values to the **Production** environment. [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build)

| Vercel variable                                  | Value                                        |
| ------------------------------------------------ | -------------------------------------------- |
| `ENABLE_EXPERIMENTAL_COREPACK`                   | `1`                                          |
| `RANKED_WORKER_URL`                              | `https://buoyant-wind-745.fly.dev`           |
| `VITE_RANKED_CONTRACT_ADDRESS`                   | `0x3A971F66cb5559ea4E6F43475140880263726B57` |
| `VITE_STAKED_RANKED_CONTRACT_ADDRESS`            | `0xAA8b46266BACD600a6F3e580689117572AcAdf2f` |
| `VITE_RANKED_CONFIDENTIAL_SHOP_CONTRACT_ADDRESS` | `0x025396090874f4F4B91AE80Ad143079625d7D82c` |

Use Vercel CLI to deploy a clean copy of the current frontend workspace. The production project is already linked locally. A new checkout can link with `vercel link --project hermes --scope 0xelegant`. Stage a build with `vercel deploy --prod --skip-domain`, check the deployment, then use `vercel promote DEPLOYMENT_URL --scope 0xelegant` after the Fly health check passes. [Deploying from the Vercel CLI](https://vercel.com/docs/projects/deploy-from-cli)

The frontend sends `/api/ranked/*` and `/api/staked-ranked/*` to Fly through the Vercel origin. That origin must match `RANKED_ORIGIN` on Fly. The database credentials and service signer keys stay on Fly. [Vercel config](../vercel.mjs) · [Vercel rewrites](https://vercel.com/docs/routing/rewrites)

## 4. Verify the hosted deployment

- **Frontend and WebGL.** Open the production `/`, start a practice flight, and steer and fire. Refresh `/ranked` directly and confirm Vercel serves the ranked page.
- **Ranked API.** Request `/api/ranked/status` on the Vercel origin. Expect HTTP 200 JSON with chain ID `11155111` and the ranked contract address above.
- **Wallet and origin.** Connect an authorized test wallet on Sepolia. Confirm the session requests reach `/api/ranked` on the Vercel origin and the session cookie has the `Secure`, `HttpOnly`, and `SameSite=Strict` attributes. Record the HTTP results and cookie attributes without copying cookie values.
- **Zama SDK and WASM.** While running an authorized scored challenge, open the browser Network panel and confirm the SDK and WASM assets load without errors. Exercise the score reveal and decryption checks in the live acceptance procedure. [Ranked proof and browser acceptance](TESTING.md#ranked-proof-binding-on-sepolia)

Record the production URL, Fly image digest, health result, and browser results in the internal release log. Mark the hosting milestone complete after those checks pass.
