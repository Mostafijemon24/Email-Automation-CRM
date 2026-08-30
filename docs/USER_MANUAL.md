# Cadence User Manual

**Cadence** is a lead management CRM. Inquiries from your websites, ads, and forms land in one place so your team can follow up, book appointments, and convert.

| | |
|---|---|
| Live site | https://email.avonixai.com |
| Who this is for | Owners, managers, and anyone who works leads day to day |
| In-app language | English — button and menu names below match the screen |

Screenshots come from a demo workspace. Your counts, names, and leads will look different. The menus and steps are the same.

---

## Contents

1. [Account: sign in, register, password](#1-account)
2. [Finding your way: sidebar and header](#2-finding-your-way)
3. [Dashboard](#3-dashboard)
4. [Leads — list, filters, clear](#4-leads)
5. [Lead detail — call, follow-up, status](#5-lead-detail)
6. [Follow-Up Queue](#6-follow-up-queue)
7. [Reports](#7-reports)
8. [Staff Performance](#8-staff-performance)
9. [Setup Center](#9-setup-center)
10. [Audit Log](#10-audit-log)
11. [Connect a WordPress form](#11-wordpress)
12. [Roles and permissions](#12-roles-and-permissions)

---

## 1. Account

### Sign in

Opening the site takes you to **Sign in**.

![Sign in](user-manual/01-sign-in.png)

1. Enter your **Email** and **Password**.
2. On a computer you trust, leave **Remember me** checked so you stay signed in longer. Uncheck it on a shared or public device.
3. Click **Sign in**.

Forgot your password? Click **Forgot password?**

### Create a workspace

Click **Create an account** at the bottom of the sign-in screen, or go to `/register`. That opens **Create your workspace**. You become the **Owner** of this workspace.

![Create your workspace](user-manual/02-create-workspace.png)

Fill in:

| Field | What to enter |
|---|---|
| **First name** / **Last name** | Your name |
| **Organization name** | Your business name |
| **Email** | The inbox that will receive the verification code |
| **Password** / **Confirm password** | At least 10 characters, mixed case, and a number |
| Terms checkbox | **I agree to the Terms of Service and Privacy Policy.** |

Click **Create Account**. Cadence emails a 6-digit code. On **Check your email**, enter it and click **Verify and continue**. If nothing arrives, click **Resend code**.

### Reset your password

![Reset password](user-manual/03-forgot-password.png)

1. Click **Forgot password?**, enter your email, then **Send reset link**.
2. Open the link in the email. Set **New password** and **Confirm password**, then **Update password**.
3. Sign in again.

If codes or reset emails never arrive, email delivery (Postmark or SMTP) is not configured on the server. That is not something you fix inside the app.

---

## 2. Finding your way

After you sign in, the left sidebar and top header stay on every screen.

### Left menu (Workspace)

| Menu | What you see |
|---|---|
| **Dashboard** | Today’s counts, funnel, sources, and categories |
| **Leads** (**My Leads** for staff) | Your pipeline list |
| **Follow-Up Queue** | Work due today and overdue (red badge = overdue count) |
| **Reports** | Conversion plus source and category reports |

### Left menu (Management)

| Menu | What you see |
|---|---|
| **Staff Performance** | Metrics by teammate |
| **Setup Center** | Business, team, categories, sources, rules, websites, import (orange badge if setup is incomplete) |
| **Audit Log** | Who changed what |

Your name and role sit at the bottom. The icon on the right is **Sign out**.

### Header (every screen)

- Search: **Search leads, phone, email…**
- **+ New Lead** — add a lead by hand
- Bell — notifications; **Mark all read**
- Moon / sun — dark or light theme

On a phone, tap **Menu** to open the sidebar.

---

## 3. Dashboard

![Dashboard](user-manual/04-dashboard.png)

Owners and managers see a snapshot of the whole business.

**Cards:** **Total Leads**, **New Leads**, **Follow-Ups Due**, **Overdue**, **Appointments**, **Converted**.

Below that:

- **Leads over time** — intake for the last 14 days
- **Conversion funnel** — Lead → Contacted → Interested → Appointments → Converted
- **Lead source performance** / **Category performance**
- **Top staff** → **View all →** (opens Staff Performance)
- **Needs attention** — overdue leads; click a name to open the record
- **Recent activity**

The staff dashboard is different: **My New Leads**, **Today's Priority**, and **My Performance** cover only work assigned to you.

---

## 4. Leads

![Leads](user-manual/05-leads.png)

This is the list you use every day.

### Filters

Dropdowns across the top:

- **All statuses**, plus category, staff, source, and priority
- Date: **Any date**, **Created today**, **Last 7 days**, **Last 30 days**
- State: **Overdue**, **Due today**, **Converted**
- Custom field (if you have any)

Click **Clear** to drop filters. To keep a set, type a name and click **Save Filter**. Click a chip later to apply it again; the **×** on a chip deletes that saved filter.

**Export** downloads a CSV of the current filter (needs `leads.export`).

### Table columns

**Lead**, **Phone**, **Category**, **Source**, **Status**, **Assigned**, **Last contact**, **Next follow-up**, **FU**, **Clear**.

Click the name or the arrow on the right to open the record. Red **Overdue** means the follow-up date has passed.

### Clear Lead (from the list)

Each row has a red trash icon in the **Clear** column. Confirm and Cadence **archives** the lead — it leaves the list, history stays. It is not a permanent delete.

For several leads: check the boxes → **Clear leads** → confirm. The same bar also has **Assign**, **Set status**, and **Close**. **Deselect** clears the checkboxes.

### New lead

Use **+ New Lead** in the header.

![New Lead](user-manual/19-new-lead-modal.png)

Enter **Full name**, **Phone**, **Email**, **Category**, **Source**, **Assign to**, and any custom fields, then **Create Lead**. If the phone or email already exists, **Possible duplicate** offers **View existing**, **Add inquiry**, or **Create new anyway**.

---

## 5. Lead detail

![Lead detail](user-manual/06-lead-detail.png)

### Contact

**Call**, **Email**, **SMS**, and **WhatsApp** open your device’s dialer, mail, messages, or WhatsApp. If there is no number or email, you get a toast — nothing is sent.

### Buttons at the top

| Button | What it does |
|---|---|
| **Edit** | Name, phone, email, priority, category, source, message |
| **Clear Lead** | Archive and return to the list |
| **Add Follow-Up** | Log the contact and set the next date |

### Actions on the right

What you see depends on your permissions and the lead’s status:

- **Assign / Reassign**
- **Schedule Appointment**
- **Mark Interested**
- **Mark as Converted** — date, revenue, notes → **Confirm Conversion**
- **Close Lead** — pick a reason, then **Close Lead**
- **Clear Lead**
- **Reopen Lead** — on closed or converted leads

If there is an appointment, status chips are **Confirmed**, **Completed**, **Cancelled**, **No Show**.

### Tabs

- **Timeline** — assignment, form submit, follow-ups, status changes
- **Follow-Ups** — each FU; **Edit** corrects it (the audit log keeps a new entry)
- **Audit** — who changed what (needs `audit.view`)

**Back to leads** returns to the list.

### Follow-up form

![Add Follow-Up](user-manual/20-follow-up-modal.png)

1. **Contact method** — Phone Call, SMS, Email, WhatsApp, No Answer, Voicemail, Other
2. **Result** — Interested, Call Back Later, Wrong Number, and so on
3. Notes
4. Next follow-up: Today / Tomorrow / In 3 days / In 1 week / In 2 weeks
5. Change status if you need to
6. **Save Follow-Up**

Typical path: **New Lead** → **Contacted** → **Follow-Up Needed** → **Interested** → **Appointment Scheduled** → **Converted**. Other endings: **Not Converted**, **Bad Lead / Closed**.

Priority: **Urgent**, **High**, **Normal**, **Low**.

---

## 6. Follow-Up Queue

![Follow-Up Queue](user-manual/07-follow-up-queue.png)

Today’s work, in four buckets:

1. **Due Today**
2. **Overdue**
3. **Upcoming**
4. **Recently Completed**

Click a name to open the lead. The **+** logs a follow-up without leaving the queue.

“Today” and overdue use **Setup Center → Business → Timezone**.

---

## 7. Reports

![Reports](user-manual/08-reports.png)

- **Conversion rate**, **Contact rate**, **Appointment rate**, **Avg revenue**
- **Source report** — leads, appointments, conversions, rate
- **Category report** — the same columns by service or category

The menu is hidden without `reports.view`.

---

## 8. Staff Performance

![Staff Performance](user-manual/09-staff-performance.png)

Columns: **Staff**, **Assigned**, **Contacted**, **Follow-ups**, **Appts**, **Converted**, **Pending**, **Overdue**, **Conv. rate**.

Needs `reports.staff_performance` (Owners and Managers have it by default; Sales Agents do not).

---

## 9. Setup Center

If setup is incomplete, Cadence may open here on first sign-in. Later, use **Setup Center** in the left menu. No code required.

Inner tabs: **Checklist**, **Business**, **Team & Roles**, **Categories**, **Lead Sources**, **Assignment Rules**, **Capture**, **Import Leads**.

### Checklist

![Checklist](user-manual/11-setup-checklist.png)

**Get Cadence ready** — *N of 7 steps complete*.

| Step | What to do |
|---|---|
| **Business profile** | Name and timezone |
| **Invite your team** | Invite the people who will call leads |
| **Lead categories** | The services or inquiry types you sell |
| **Lead sources** | Where leads come from |
| **Assignment rules** | Who should get each category |
| **Connect lead capture** | Point a website form at Cadence |
| **Send a test lead** | Confirm the pipeline end to end |

Finished steps show **Review**. Incomplete steps show **Set up**.

### Business

![Business profile](user-manual/12-setup-business.png)

| Field | Meaning |
|---|---|
| **Business name** | Workspace label (saves when you leave the field) |
| **Business type** | Multi-vertical, Dental, Legal, Marketing Agency, and others — a label only |
| **Timezone** | Drives “today” and overdue (example: **America/New_York**, **Asia/Dhaka**) |
| **Currency** | Conversion value — **USD**, **BDT**, and others |

### Team & Roles

![Team & Roles](user-manual/13-setup-team.png)

**+ Invite** → name, email, role (**Sales Agent** / **Manager** / **Viewer**) → **Send invite**. They set a password from the email.

Each row shows Active or Removed. You cannot remove the Owner. Deactivating staff asks you to reassign open leads.

**What each role can access** is the permission matrix. Owner cells are locked. See [Roles and permissions](#12-roles-and-permissions).

### Categories

![Categories](user-manual/14-setup-categories.png)

Each service or inquiry type is a category — for example Logo Design or Dental Implants.

- Color, name, **default assignee** (**Unassigned** or a teammate)
- Reorder, active toggle, trash (in-use categories may deactivate instead of delete)
- Type a name at the bottom and click **Add**

The WordPress plugin **Category** field must match this name. If it does not exist yet, Cadence creates it.

### Lead Sources

![Lead Sources](user-manual/15-setup-sources.png)

**Connect where leads come from.**

| Source | What to do |
|---|---|
| **Facebook** / **Instagram** | **Connect** → Facebook sign-in (app keys live on the server; you do not paste them) |
| **Google Ads** / **Google Business** | **Connect** → Google sign-in |
| **Website Form** / **WordPress Form** / **API** / **Webhook** | **Connect** → copy **Address to paste** and **Secret key** |
| **CSV Import** | **Upload spreadsheet** → Import tab |
| Another name | Type it at the bottom and **Add source** |

Status: **Not connected**, **Ready**, **Connected**. After a connect, use **Manage** or **Disconnect**. If a key leaks, **Make a new key** — the old one stops working.

### Assignment Rules

![Assignment Rules](user-manual/16-setup-rules.png)

Who gets a new lead.

1. **When category is** … **and source is** (**Any source** or a specific one)
2. **assign to** a teammate
3. **Save Rule**

Category **default assignee** is also used. Click **Send Test Lead**. On success you see *Test lead received…* — then check **Leads**.

### Capture (website)

![Capture](user-manual/17-setup-capture.png)

Add the site that should send form submissions.

1. **Website name**, **Domain** (optional), **Form name** (for example Contact form)
2. Pick a **Lead source** and click **Connect**
3. **Copy URL** and **Copy key** — paste those for your web developer or WordPress
4. **Download WordPress plugin**

If one site has several forms, give each a distinct form name.

### Import Leads

![Import Leads](user-manual/18-setup-import.png)

1. **Upload** — upload or paste CSV → **Analyze file** (or **Load sample file** to practice)
2. **Map fields** — map columns: Name (required), Email, Phone, Category, Lead Source, Message. Set default source/category, **Auto (assignment rules)**, and on duplicates **Skip** or **Create new anyway**
3. **Preview & validate →** — valid / duplicates / errors
4. **Import N Leads**
5. **Done** — Created / Updated / Duplicates / Skipped / Failed → **View imported leads**

**Import history** lists earlier jobs.

---

## 10. Audit Log

![Audit Log](user-manual/10-audit-log.png)

Who assigned, edited, archived, or converted a lead, and when. Entries cannot be deleted. Needs `audit.view`.

---

## 11. WordPress

1. In Cadence, copy the URL and secret key from **Setup Center → Capture** (or Lead Sources). Download the plugin zip from `/cadence-leads.zip` or **Download WordPress plugin**.
2. In WordPress: **Plugins → Add New → Upload**, then activate.
3. Open **Settings → Cadence Leads**:

| Field | Value |
|---|---|
| **Cadence URL** | The address you copied |
| **Secret key** | The key you copied |
| **Form name in Cadence** | The name you used in Capture, for example Contact form |
| **Lead source (optional)** | Leave blank to use the mapping in Cadence |
| **Category (optional)** | The **exact** category name; Cadence creates it if it is new. Blank uses the category linked to this website |

Click **Save Changes**. After that, any public form on the site (page, pop-up, any builder) posts into Cadence. Login, search, comments, and checkout are ignored.

Optional shortcode: `[cadence_form]` — Name, Email, Phone, Message, **Send**.

Confirm a new row under **Leads**. If nothing arrives, check that the URL, key, and form name match.

---

## 12. Roles and permissions

| Role (as shown in the UI) | Typical access |
|---|---|
| **Owner** | Everything; the role matrix is locked |
| **Manager** | Almost everything; cannot edit roles by default |
| **Sales Agent** | Own leads: create, edit, convert, follow up, clear |
| **Viewer** | View only |

Permission groups (toggles on the matrix):

**Leads** — view all, view assigned only, create, edit, convert, assign, reassign, archive (Clear), export  
**Follow-ups** — view all or assigned, create, edit  
**Appointments** — view, create, edit  
**Reports** — reports, staff performance, conversion  
**Settings** — configuration, roles  
**Audit** — audit log  
**Staff** — staff accounts

If a menu is missing, check that the matching box is checked on the role matrix.

---

## Quick troubleshooting

| Problem | What to do |
|---|---|
| OTP or reset email never arrives | Ask whoever runs the server whether email is configured |
| Form leads do not show up | Match URL, key, and form name in Capture; click Save Changes in WordPress |
| Lead lands in the wrong category | Match the WordPress Category name to Cadence; leave it blank to use the website-linked category |
| No Clear button | Viewers cannot archive; Agents, Managers, and Owners can |
| Overdue on the wrong day | Set **Business → Timezone** |
| Facebook / Google Connect fails | The server is missing app keys — that is a technical setup, not something you paste in Setup Center |

---

Server deploy: [DEPLOY.md](DEPLOY.md)  
Short first-time setup: [SETUP_GUIDE.md](SETUP_GUIDE.md)
