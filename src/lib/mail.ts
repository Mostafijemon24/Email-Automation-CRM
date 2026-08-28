import net from "node:net";
import tls from "node:tls";
import { appUrl, isProduction } from "./config";
import { logError, logInfo } from "./log";

export type MailResult = { sent: boolean; previewUrl?: string; reason?: string };

type MailInput = { to: string; subject: string; text: string; html?: string };

export function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_HOST !== "mock");
}

export function postmarkConfigured() {
  return Boolean(process.env.POSTMARK_SERVER_TOKEN);
}

export function mailConfigured() {
  return postmarkConfigured() || smtpConfigured();
}

export function mockMailEnabled() {
  return !isProduction() && (process.env.SMTP_HOST === "mock" || process.env.MAIL_TRANSPORT === "json");
}

function postmarkStream() {
  return process.env.POSTMARK_MESSAGE_STREAM || "outbound";
}

async function sendPostmark(input: MailInput): Promise<MailResult> {
  const token = process.env.POSTMARK_SERVER_TOKEN || "";
  const res = await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Postmark-Server-Token": token,
    },
    body: JSON.stringify({
      From: process.env.EMAIL_FROM || "Cadence <noreply@example.com>",
      To: input.to,
      Subject: input.subject,
      TextBody: input.text,
      HtmlBody: input.html || undefined,
      MessageStream: postmarkStream(),
    }),
  });
  if (!res.ok) {
    await res.text();
    logError(new Error("Postmark send failed"), { code: "postmark" });
    return { sent: false, reason: `Postmark ${res.status}` };
  }
  return { sent: true };
}

function envelopeFrom() {
  const from = process.env.EMAIL_FROM || "Cadence <noreply@example.com>";
  const m = from.match(/<([^>]+)>/);
  return m?.[1] || from;
}

async function readLine(socket: net.Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    const onData = (buf: Buffer) => {
      socket.off("error", onErr);
      resolve(buf.toString("utf8"));
    };
    const onErr = (err: Error) => {
      socket.off("data", onData);
      reject(err);
    };
    socket.once("data", onData);
    socket.once("error", onErr);
  });
}

async function expectCode(socket: net.Socket, prefix: string) {
  let acc = "";
  for (let i = 0; i < 12; i++) {
    acc += await readLine(socket);
    const lines = acc.split(/\r?\n/).filter(Boolean);
    const last = lines[lines.length - 1] || "";
    if (/^\d{3}-/.test(last)) continue;
    if (!last.startsWith(prefix)) {
      throw new Error(`SMTP unexpected: ${last.slice(0, 180)}`);
    }
    return acc;
  }
  throw new Error("SMTP conversation stalled");
}

async function cmd(socket: net.Socket, line: string, prefix: string) {
  socket.write(line + "\r\n");
  return expectCode(socket, prefix);
}

async function authenticate(socket: net.Socket, ehlo: string) {
  const smtpUser = process.env.SMTP_USER || "";
  const smtpPass = process.env.SMTP_PASS || "";
  if (!smtpUser) return;
  const offersPlain = /AUTH[^\r\n]*PLAIN/i.test(ehlo);
  const offersLogin = /AUTH[^\r\n]*LOGIN/i.test(ehlo);
  if (offersLogin && !offersPlain) {
    await cmd(socket, "AUTH LOGIN", "334");
    await cmd(socket, Buffer.from(smtpUser, "utf8").toString("base64"), "334");
    await cmd(socket, Buffer.from(smtpPass, "utf8").toString("base64"), "235");
    return;
  }
  const token = Buffer.from(`\0${smtpUser}\0${smtpPass}`, "utf8").toString("base64");
  await cmd(socket, `AUTH PLAIN ${token}`, "235");
}

async function deliver(socket: net.Socket, input: MailInput, greet: boolean) {
  if (greet) await expectCode(socket, "220");
  const ehlo = await cmd(socket, "EHLO cadence", "250");
  await authenticate(socket, ehlo);
  const from = process.env.EMAIL_FROM || "Cadence <noreply@example.com>";
  await cmd(socket, `MAIL FROM:<${envelopeFrom()}>`, "250");
  await cmd(socket, `RCPT TO:<${input.to}>`, "250");
  await cmd(socket, "DATA", "354");
  const body = [
    `From: ${from}`,
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    input.text,
    ".",
  ].join("\r\n");
  socket.write(body + "\r\n");
  await expectCode(socket, "250");
  socket.write("QUIT\r\n");
  socket.end();
}

async function sendSmtp(input: MailInput): Promise<MailResult> {
  const host = process.env.SMTP_HOST!;
  const port = Number(process.env.SMTP_PORT || 587);
  const useTls = port === 465;

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ sent: false, reason: "SMTP timeout" }), 15000);
    const finish = (result: MailResult) => {
      clearTimeout(timer);
      resolve(result);
    };

    if (useTls) {
      const socket = tls.connect({ host, port, servername: host }, async () => {
        try {
          await deliver(socket, input, true);
          finish({ sent: true });
        } catch (e) {
          socket.destroy();
          finish({ sent: false, reason: (e as Error).message });
        }
      });
      socket.on("error", (err) => finish({ sent: false, reason: err.message }));
      return;
    }

    const socket = net.createConnection({ host, port }, async () => {
      try {
        await expectCode(socket, "220");
        const ehlo = await cmd(socket, "EHLO cadence", "250");
        if (/STARTTLS/i.test(ehlo) || port === 587) {
          socket.write("STARTTLS\r\n");
          await expectCode(socket, "220");
          const secure = tls.connect({ socket, servername: host }, async () => {
            try {
              await deliver(secure, input, false);
              finish({ sent: true });
            } catch (e) {
              secure.destroy();
              finish({ sent: false, reason: (e as Error).message });
            }
          });
          secure.on("error", (err) => finish({ sent: false, reason: err.message }));
          return;
        }
        await deliver(socket, input, false);
        finish({ sent: true });
      } catch (e) {
        socket.destroy();
        finish({ sent: false, reason: (e as Error).message });
      }
    });
    socket.on("error", (err) => finish({ sent: false, reason: err.message }));
  });
}

export async function sendMail(input: MailInput): Promise<MailResult> {
  if (mockMailEnabled()) {
    logInfo("mail.mock", { to: input.to, subject: input.subject });
    return { sent: true, reason: "mock" };
  }
  if (postmarkConfigured()) {
    try {
      return await sendPostmark(input);
    } catch (e) {
      logError(e, { code: "postmark" });
      return { sent: false, reason: (e as Error).message };
    }
  }
  if (smtpConfigured()) {
    try {
      return await sendSmtp(input);
    } catch (e) {
      logError(e, { code: "smtp" });
      return { sent: false, reason: (e as Error).message };
    }
  }
  if (isProduction()) {
    return { sent: false, reason: "POSTMARK_SERVER_TOKEN or SMTP_HOST is not configured" };
  }
  return { sent: false, reason: "Email not configured (development)" };
}

export async function sendPasswordResetMail(email: string, token: string): Promise<MailResult> {
  const url = `${appUrl()}/reset-password?token=${token}`;
  const result = await sendMail({
    to: email,
    subject: "Reset your Cadence password",
    text: `Reset your password: ${url}\nThis link expires in 1 hour.`,
  });
  if (!result.sent && !isProduction()) {
    logInfo("Password reset link prepared (not emailed)", { email });
    console.info(`[dev] Password reset link for ${email}: ${url}`);
    return { ...result, previewUrl: url };
  }
  if (!result.sent && isProduction()) {
    logError(new Error(result.reason || "mail not sent"), { code: "password_reset_mail" });
  }
  return result;
}

export async function sendStaffInvitationEmail(email: string, token: string, orgName: string): Promise<MailResult> {
  const url = `${appUrl()}/reset-password?token=${token}`;
  const result = await sendMail({
    to: email,
    subject: `You're invited to ${orgName} on Cadence`,
    text: `You've been invited to ${orgName}. Set your password: ${url}\nThis link expires in 72 hours.`,
  });
  if (!result.sent && !isProduction()) {
    logInfo("Staff invite link prepared (not emailed)", { email });
    console.info(`[dev] Staff invite for ${email}: ${url}`);
    return { ...result, previewUrl: url };
  }
  return result;
}

/** @deprecated use sendStaffInvitationEmail */
export const sendStaffInviteMail = sendStaffInvitationEmail;

export async function sendVerificationEmail(email: string, code: string): Promise<MailResult> {
  const result = await sendMail({
    to: email,
    subject: "Your Cadence verification code",
    text: `Your verification code is ${code}. It expires in 10 minutes. If you did not create an account, ignore this email.`,
  });
  if (!result.sent && !isProduction()) {
    logInfo("Verification code prepared (not emailed)", { email });
    console.info(`[dev] OTP for ${email} (do not use this log in production)`);
    return { ...result, previewUrl: "console" };
  }
  return result;
}

export async function sendNotificationEmail(email: string, subject: string, text: string): Promise<MailResult> {
  return sendMail({ to: email, subject, text });
}

export async function sendPasswordResetEmail(email: string, token: string): Promise<MailResult> {
  return sendPasswordResetMail(email, token);
}
