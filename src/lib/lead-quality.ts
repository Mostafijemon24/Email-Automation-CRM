import { errors } from "./errors";
import { normalizeEmail, normalizePhone } from "./normalize";

const PROBE = /[\x00-\x08\x0b\x0c\x0e-\x1f<>"'\\]/;

export function inboundContactIssue(input: { name?: string | null; email?: string | null; phone?: string | null }) {
  const name = (input.name || "").trim();
  if (!name) return "name is required";
  if (name.length < 2) return "name is too short";
  if (PROBE.test(name)) return "name looks invalid";

  const emailRaw = (input.email || "").trim();
  const phoneRaw = (input.phone || "").trim();
  if (emailRaw && (PROBE.test(emailRaw) || !normalizeEmail(emailRaw))) return "email is invalid";
  if (phoneRaw && (PROBE.test(phoneRaw) || !normalizePhone(phoneRaw))) return "phone is invalid";
  if (!normalizeEmail(emailRaw) && !normalizePhone(phoneRaw)) return "email or phone is required";
  return null;
}

export function requireInboundContact(input: { name?: string | null; email?: string | null; phone?: string | null }) {
  const issue = inboundContactIssue(input);
  if (issue) throw errors.validation(issue);
}
