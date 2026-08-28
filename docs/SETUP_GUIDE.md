# Cadence setup guide (for business owners)

This guide is for the person who owns the business. You do not need to write code.

## 1. Create your workspace

1. Open Cadence in your browser.
2. Choose **Create a workspace**.
3. Enter your name, business name, email, and a strong password (at least 10 characters, with a number and mixed case).
4. Check the box that you agree Cadence will store your data and send service emails.
5. Open your email and enter the **6-digit code**.

If you already have a login, use **Sign in**. Use **Forgot password** if you need a reset link.

**Remember me** keeps you signed in longer on this computer. Use it only on devices you trust.

## 2. Setup Center

After you verify your email, Cadence opens Setup Center. Complete the required steps:

1. **Business profile** — name and timezone (this controls “today” and overdue dates).
2. **Team** — invite people who will call leads (optional at first).
3. **Lead categories** — the types of work you sell (for example: cleaning, consulting, a case type). Use words your customers use.
4. **Lead sources** — where inquiries come from (website, ads, referral).
5. **Who should receive new leads** — on Configuration, assign a default teammate to a category.
6. **Connect your website** — add the site that should send forms.
7. **Email delivery** — your technical contact must connect Postmark or SMTP on the server. You can tap **Send me a test email** after that is done.
8. **Import existing leads** — optional CSV upload.
9. **Send a test lead** — creates a sample so you can see the pipeline.
10. **Finish setup**.

You can leave Setup Center and come back from the left menu.

## 3. Connect a website form

1. Open **Website forms**.
2. Name the website and (optionally) its address.
3. Name the form (for example “Contact form”).
4. Save, then **copy the address and the secret key**.
5. Send those two things to whoever built the website.

**WordPress:** ask them to connect the form plugin to that address and include the secret key. Any plugin that can send a form to a URL can work.

**Custom website:** they send a POST request with name, email, phone, category, message, and source. The secret key is what ties the form to *your* workspace. Nobody can pick another company’s data.

Then use **Send test lead** and open **Leads** to confirm it arrived.

## 4. Daily work

- **Dashboard** shows live counts from your database.
- **Leads** is the pipeline. Search and filters run on the server.
- **Follow-Up Queue** lists overdue and due-today work.
- Staff only see leads assigned to them unless you give them broader permission.

## 5. Team

On **Roles & Permissions**:

- Invite with name and email (they set a password from the email).
- **Resend invite** if they lost the message.
- **Deactivate** instead of deleting. Cadence will ask how to reassign open leads so history still shows who did the work.

## 6. Import a spreadsheet

1. Export Excel or Google Sheets as CSV.
2. Open **Import leads**, choose the file, **Analyze**.
3. Match columns (Name is required).
4. **Preview** to see errors and possible duplicates.
5. **Confirm import**. Cadence records who imported, and how many were created, skipped, or failed.

## 7. If something fails

Cadence will not pretend it worked. You should see an error message and can try again. If email codes never arrive, the server is missing Postmark/SMTP — that is a technical setting, not something you fix in the app.
