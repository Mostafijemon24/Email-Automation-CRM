# Cadence — Live deploy guide

সাইট: **https://email.avonixai.com**  
সার্ভার পাথ: `/var/www/cadence`  
PM2: `cadence` · পোর্ট: `127.0.0.1:3021`  
GitHub: `Mostafijemon24/Email-Automation-CRM` (`main`)

কখনো চালাবেন না: `prisma migrate deploy` · `prisma migrate reset` · `npm run db:seed`

স্টেজিং আর নেই। `staging-email.avonixai.com` লাইভে 301 করে। অন্য অ্যাপ (`avonix-ai-web`, `events-os`, ইত্যাদি) স্পর্শ করবেন না।

---

## প্রতিবার কোড আপডেট (নিরাপদ)

ল্যাপটপে:

```bash
git add -A
git commit -m "Your message"
git push origin main
```

সার্ভারে SSH করে:

```bash
cd /var/www/cadence
git config core.sshCommand "ssh -i /root/.ssh/cadence_github_deploy -o IdentitiesOnly=yes"
git remote set-url origin git@github.com:Mostafijemon24/Email-Automation-CRM.git
git fetch origin
git reset --hard origin/main
bash deploy/deploy.sh
```

চেক:

```bash
curl -fsS http://127.0.0.1:3021/api/health
curl -fsS https://email.avonixai.com/api/health
pm2 describe cadence | head
```

`.env` কপি/প্রিন্ট করবেন না। টোকেন চ্যাটে পেস্ট করবেন না।

---

## `.env` কী থাকতে হবে (মান দেখাবেন না)

| Key | নোট |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `postgresql://…` |
| `APP_URL` | `https://email.avonixai.com` |
| `DEMO_MODE` | `false` |
| `AUTH_SECRET` | session |
| `CRON_SECRET` | overdue job |
| `SETUP_SECRET` | শুধু প্রথম Owner তৈরি |
| `EMAIL_FROM` | কোট দিন যদি স্পেস/`<>` থাকে |
| `POSTMARK_SERVER_TOKEN` | HTTP API (SMTP_PASS-এর একই টোকেনও চলে) |

স্পেস বা `<>` থাকলে কোট: `EMAIL_FROM="Cadence <noreply@…>"`

ডেটাবেস নাম দেখতে (পাসওয়ার্ড ছাড়া):

```bash
grep '^DATABASE_URL=' /var/www/cadence/.env | sed 's/.*@/DATABASE_URL=[REDACTED]@/'
```

---

## খালি ডেটাবেস (শুধু যখন সব মুছতে চান)

এতে সব লিড/ইউজার চলে যায়। নিশ্চিত না হলে স্কিপ করুন।

```bash
cd /var/www/cadence
set -a && . ./.env && set +a

# সুপারইউজার দিয়ে খালি DB (উদাহরণ)
# DROP SCHEMA public CASCADE; CREATE SCHEMA public; ALTER SCHEMA public OWNER TO <dbuser>;

CONFIRM=APPLY_EMPTY_POSTGRES bash deploy/apply-postgres-baseline.sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/postgres/0002_auth_import_setup.sql
npx prisma generate --schema prisma/schema.postgresql.prisma
npm run db:seed:production
```

প্রথম Owner (`SETUP_SECRET` হেডার, ইউজার ০ হলেই কাজ করে):

```bash
curl -sS -X POST http://127.0.0.1:3021/api/setup \
  -H "content-type: application/json" \
  -H "x-setup-secret: YOUR_SETUP_SECRET" \
  -d '{"name":"Your Name","email":"you@domain.com","password":"YOUR_PASSWORD","organizationName":"Avonix AI","signIn":false}'
```

---

## Apache

`email.avonixai.com` → `http://127.0.0.1:3021/`  
`staging-email.avonixai.com` → `Redirect permanent / https://email.avonixai.com/`

কনফ বদলালে:

```bash
/usr/local/cpanel/scripts/rebuildhttpdconf
systemctl reload httpd
```

---

## Overdue cron

প্রতি ১৫ মিনিট (`CRON_SECRET` crontab-এ, URL-এ নয়):

```
*/15 * * * * curl -fsS -X POST -H "x-cron-secret: YOUR_CRON_SECRET" https://email.avonixai.com/api/jobs/overdue >/dev/null 2>&1
```

---

## সমস্যা হলে

| লক্ষণ | কী করবেন |
|---|---|
| GitHub `Repository not found` | `core.sshCommand` = `/root/.ssh/cadence_github_deploy` |
| `prisma generate` sqlite | পরে: `npx prisma generate --schema prisma/schema.postgresql.prisma` |
| `.env source` ফেল | `EMAIL_FROM` / `SETUP_ORG_NAME` কোট করুন |
| পোর্ট ৩০২১ ডাউন | `pm2 logs cadence --lines 80` |
| ইমেইল যায় না | `POSTMARK_SERVER_TOKEN` আছে কি, `EMAIL_FROM` ভেরিফায়েড কি |

লগইন: https://email.avonixai.com  
প্রথমবার: Setup Center → ক্যাটাগরি / ওয়েবসাইট / টিম।
