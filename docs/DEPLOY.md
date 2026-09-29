# Cadence — Live deploy guide

সাইট: **https://email.avonixai.com**  
সার্ভার: `/var/www/cadence`  
PM2: `cadence` · `127.0.0.1:3021`  
GitHub: https://github.com/Mostafijemon24/Email-Automation-CRM (`main`)

**কখনো চালাবেন না:** `prisma migrate deploy` · `prisma migrate reset` · `npm run db:seed`  
এগুলো ডেমো/Northwind ডেটা লোড করে বা ডেটাবেস মুছে ফেলে।

`DEMO_MODE` সবসময় `false`। ডেমো ইউজার, ডেমো লিড, বা `seed.avonix` নেই।

স্টেজিং আর নেই। `staging-email.avonixai.com` লাইভে 301। অন্য অ্যাপ (`avonix-ai-web`, `events-os`, ইত্যাদি) স্পর্শ করবেন না।

---

## ১) প্রতিবার কোড আপডেট

ল্যাপটপে (ইতিমধ্যে `main`-এ পুশ করা থাকলে সার্ভার থেকে শুরু):

```bash
git push origin main
```

সার্ভারে SSH:

```bash
cd /var/www/cadence
git config core.sshCommand "ssh -i /root/.ssh/cadence_github_deploy -o IdentitiesOnly=yes"
git remote set-url origin git@github.com:Mostafijemon24/Email-Automation-CRM.git
git fetch origin
git reset --hard origin/main
git clean -fd
bash deploy/deploy.sh
```

চেক (টোকেন/পাসওয়ার্ড প্রিন্ট করবেন না):

```bash
curl -fsS http://127.0.0.1:3021/api/health
curl -fsS https://email.avonixai.com/api/health
pm2 describe cadence | head
```

`.env` কপি বা চ্যাটে পেস্ট করবেন না।

---

## ২) `.env` কী থাকতে হবে (মান দেখাবেন না)

| Key | নোট |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `postgresql://…` |
| `APP_URL` | `https://email.avonixai.com` |
| `DEMO_MODE` | `false` |
| `AUTH_SECRET` | session |
| `CRON_SECRET` | overdue job |
| `SETUP_SECRET` | শুধু প্রথম Owner |
| `EMAIL_FROM` | স্পেস/`<>` থাকলে কোট |
| `POSTMARK_SERVER_TOKEN` | HTTP API |
| `META_APP_ID` | Facebook app (once). Tenants only click Connect |
| `META_APP_SECRET` | Facebook app secret |
| `META_WEBHOOK_VERIFY_TOKEN` | any long random string you also paste in Meta webhooks |
| `GOOGLE_CLIENT_ID` | Google Cloud OAuth client (once) |
| `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth secret |
| `GOOGLE_ADS_DEVELOPER_TOKEN` | optional; Ads API scope |
| `EVONICX_LEAD_DASHBOARD_KEY` | Hub `POST /api/receive-leads` |
| `EVONICX_SITE_TOKENS` | shown in API & Integrations |
| `EVONICX_DEFAULT_ORG_ID` | Hub org target (cuid or name) |
| `EVONICX_NOTIFY_EMAIL` | shown in API & Integrations |

Facebook app dashboard (once, not per user):

- OAuth redirect: `https://email.avonixai.com/api/oauth/meta/callback`
- Webhook: `https://email.avonixai.com/api/webhooks/meta` · field `leadgen` · verify token = `META_WEBHOOK_VERIFY_TOKEN`

Google Cloud OAuth (once):

- Redirect: `https://email.avonixai.com/api/oauth/google/callback`

After env keys are set: `pm2 restart cadence --update-env`

Tenants never paste these. Setup Center → Lead Sources → Connect → Facebook/Google sign-in.

স্পেস বা `<>` থাকলে: `EMAIL_FROM="Cadence <noreply@…>"`

`DEMO_MODE=true` সেট করবেন না।

ডেটাবেস হোস্ট দেখতে (পাসওয়ার্ড ছাড়া):

```bash
grep '^DATABASE_URL=' /var/www/cadence/.env | sed 's/.*@/DATABASE_URL=[REDACTED]@/'
grep '^DEMO_MODE=' /var/www/cadence/.env
```

---

## ৩) খালি ডেটাবেস (শুধু যখন সব মুছতে চান)

এতে সব লিড ও ইউজার চলে যায়। নিশ্চিত না হলে স্কিপ।

```bash
cd /var/www/cadence
set -a && . ./.env && set +a

CONFIRM=APPLY_EMPTY_POSTGRES bash deploy/apply-postgres-baseline.sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/postgres/0002_auth_import_setup.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/postgres/0003_oauth_connections.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/postgres/0004_outgoing_webhooks.sql
npx prisma generate --schema prisma/schema.postgresql.prisma
npm run db:seed:production
```

`db:seed:production` শুধু org ডিফল্ট (ক্যাটাগরি/স্ট্যাটাস)। ইউজার বা লিড তৈরি করে না।

প্রথম Owner (`SETUP_SECRET`, ইউজার ০ হলেই কাজ করে)। পাসওয়ার্ড চ্যাটে লিখবেন না — সার্ভারে নিজে রান করুন:

```bash
curl -sS -X POST http://127.0.0.1:3021/api/setup \
  -H "content-type: application/json" \
  -H "x-setup-secret: YOUR_SETUP_SECRET" \
  -d '{"name":"Your Name","email":"you@domain.com","password":"YOUR_PASSWORD","organizationName":"Avonix AI","signIn":false}'
```

অথবা সাইটে **Create an account** (`/register`) + ইমেইল OTP।

---

## ৪) Apache

`email.avonixai.com` → `http://127.0.0.1:3021/`  
`staging-email.avonixai.com` → `Redirect permanent / https://email.avonixai.com/`

```bash
/usr/local/cpanel/scripts/rebuildhttpdconf
systemctl reload httpd
```

---

## ৫) Overdue cron

প্রতি ১৫ মিনিট (`CRON_SECRET` হেডারে, URL-এ নয়):

```
*/15 * * * * curl -fsS -X POST -H "x-cron-secret: YOUR_CRON_SECRET" https://email.avonixai.com/api/jobs/overdue >/dev/null 2>&1
```

---

## ৬) WordPress প্লাগিন

জিপ: `public/cadence-leads.zip` (সোর্স: `wordpress/cadence-leads/`)  
ডাউনলোড: https://email.avonixai.com/cadence-leads.zip

সাইটে: **Plugins → Upload** → Activate → **Settings → Cadence Leads** → Cadence থেকে URL ও secret key পেস্ট।  
সাইটে কানেক্ট থাকলে যেকোনো পাবলিক ফর্ম সাবমিট (যেকোনো বিল্ডার, পপ-আপসহ) অটো; লগইন/সার্চ/চেকআউট বাদ। অপশনাল শর্টকোড `[cadence_form]`।

---

## সমস্যা হলে

| লক্ষণ | কী করবেন |
|---|---|
| GitHub `Repository not found` | `core.sshCommand` = `/root/.ssh/cadence_github_deploy` |
| `prisma generate` sqlite | `npx prisma generate --schema prisma/schema.postgresql.prisma` |
| `.env source` ফেল | `EMAIL_FROM` কোট করুন |
| পোর্ট ৩০২১ ডাউন | `pm2 logs cadence --lines 80` |
| ইমেইল যায় না | `POSTMARK_SERVER_TOKEN` ও ভেরিফায়েড `EMAIL_FROM` |

লগইন: https://email.avonixai.com  
প্রথমবার: Setup Center → বিজনেস, টিম, ক্যাটাগরি, সোর্স, রুলস, ওয়েবসাইট।
