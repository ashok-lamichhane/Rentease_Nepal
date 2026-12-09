/**
 * Helpers for the MONGO_URL environment variable.
 *
 * normalizeMongoUrl() fixes the usual copy-paste mistakes so the server can start:
 *   - spaces, line breaks or quotes around the value
 *   - "MONGO_URL=" pasted in front of the value
 *   - special characters in the password (@ / : ? # ...) that were not URL-encoded
 *
 * describeMongoUrl() explains what is wrong with a value WITHOUT revealing the password,
 * so it is safe to print in deploy logs.
 */

const SCHEME = /^mongodb(\+srv)?:\/\//;

function encodePart(part) {
  let decoded = part;
  try {
    decoded = decodeURIComponent(part); // already-encoded values (%40) stay the same
  } catch (_) {
    /* contains a lone % : encode it as is */
  }
  return encodeURIComponent(decoded);
}

function normalizeMongoUrl(raw) {
  let url = String(raw || "").trim();
  url = url.replace(/^MONGO_URL\s*=\s*/i, "").trim();
  url = url.replace(/^(['"])(.*)\1$/s, "$2").trim();

  const scheme = url.match(SCHEME);
  if (!scheme) return url;

  const rest = url.slice(scheme[0].length);
  const at = rest.lastIndexOf("@"); // the LAST @ separates the login from the cluster address
  if (at === -1) return url;

  const login = rest.slice(0, at);
  const sep = login.indexOf(":");
  const user = sep === -1 ? login : login.slice(0, sep);
  const pass = sep === -1 ? null : login.slice(sep + 1);
  const fixedLogin = encodePart(user) + (pass === null ? "" : ":" + encodePart(pass));
  return scheme[0] + fixedLogin + "@" + rest.slice(at + 1);
}

function describeMongoUrl(raw) {
  const value = String(raw || "");
  const url = value.trim();
  const scheme = url.match(SCHEME);
  const lines = [
    `length: ${value.length} characters` +
      (value !== url ? " (has spaces or line breaks around it)" : ""),
    scheme
      ? `starts with: ${scheme[0]}`
      : `does NOT start with mongodb+srv:// (starts with "${url.slice(0, 6).replace(/[^\w+:=/"' ]/g, "?")}…")`,
  ];
  if (scheme) {
    const rest = url.slice(scheme[0].length);
    const ats = (rest.match(/@/g) || []).length;
    lines.push(`@ signs after the scheme: ${ats}` + (ats > 1 ? "  <-- password contains @, must be written as %40" : ""));
    if (ats) {
      const at = rest.lastIndexOf("@");
      const login = rest.slice(0, at);
      const sep = login.indexOf(":");
      const user = sep === -1 ? login : login.slice(0, sep);
      const pass = sep === -1 ? "" : login.slice(sep + 1);
      const host = rest.slice(at + 1).split(/[/?]/)[0];
      lines.push(`user: ${user || "(empty)"}`);
      lines.push(`password: ${pass.length} characters` +
        (/[<>]/.test(pass) ? "  <-- still contains <...> placeholder" : "") +
        (/[@/:?#[\]]/.test(pass) ? "  <-- has characters that must be URL-encoded" : ""));
      lines.push(`cluster host: ${host || "(EMPTY)  <-- nothing after the @"}` +
        (host && !/\.mongodb\.net$/.test(host) && scheme[1] ? "  <-- expected …mongodb.net" : ""));
    } else {
      lines.push("no user:password@ part found");
    }
  }
  return lines.map((l) => "  - " + l).join("\n");
}

module.exports = { normalizeMongoUrl, describeMongoUrl };
