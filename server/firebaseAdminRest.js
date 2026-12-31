import { createSign, createVerify } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DATASTORE_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedAccessToken = null;
let cachedCerts = null;

function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input) {
  return Buffer.from(String(input || ""), "base64url");
}

export function getFirebaseAdminConfig(env = process.env) {
  const jsonRaw = env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (jsonRaw) {
    let parsed;
    try {
      const text = jsonRaw.trim().startsWith("{")
        ? jsonRaw
        : Buffer.from(jsonRaw.trim(), "base64").toString("utf8");
      parsed = JSON.parse(text);
    } catch {
      console.error("Firebase Admin config invalid: FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON or base64.");
      return null;
    }

    const camposAusentes = ["project_id", "client_email", "private_key"]
      .filter((campo) => !parsed?.[campo]);
    if (camposAusentes.length > 0) {
      console.error(`Firebase Admin config invalid: service account JSON is missing fields: ${camposAusentes.join(", ")}.`);
      return null;
    }

    return {
      projectId: String(parsed.project_id).trim(),
      clientEmail: String(parsed.client_email).trim(),
      privateKey: String(parsed.private_key).replace(/\\n/g, "\n"),
    };
  }

  const projectId = String(
    env.FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    env.VITE_FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ""
  ).trim();
  const clientEmail = String(env.FIREBASE_CLIENT_EMAIL || process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  const privateKey = String(env.FIREBASE_PRIVATE_KEY || process.env.FIREBASE_PRIVATE_KEY || "")
    .replace(/\\n/g, "\n")
    .trim();

  if (!projectId || !clientEmail || !privateKey) {
    const variaveisAusentes = [
      ...(!projectId ? ["FIREBASE_PROJECT_ID or VITE_FIREBASE_PROJECT_ID"] : []),
      ...(!clientEmail ? ["FIREBASE_CLIENT_EMAIL"] : []),
      ...(!privateKey ? ["FIREBASE_PRIVATE_KEY"] : []),
    ];
    console.error(`Firebase Admin config missing environment variables: ${variaveisAusentes.join(", ")}.`);
    return null;
  }

  return { projectId, clientEmail, privateKey };
}

export function getFirebaseProjectId(env = process.env) {
  const adminCfg = getFirebaseAdminConfig(env);
  if (adminCfg?.projectId) return adminCfg.projectId;
  return String(
    env.FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    env.VITE_FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ""
  ).trim();
}

async function getServiceAccessToken(config) {
  const now = Math.floor(Date.now() / 1000);
  if (
    cachedAccessToken &&
    cachedAccessToken.clientEmail === config.clientEmail &&
    cachedAccessToken.expiresAt - 60 > now
  ) {
    return cachedAccessToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(JSON.stringify({
    iss: config.clientEmail,
    scope: DATASTORE_SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  }));
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(config.privateKey).toString("base64url");
  const assertion = `${signingInput}.${signature}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Falha OAuth2 Service Account (${response.status}): ${errText.slice(0, 120)}`);
  }

  const data = await response.json();
  cachedAccessToken = {
    clientEmail: config.clientEmail,
    token: data.access_token,
    expiresAt: now + Number(data.expires_in || 3600),
  };
  return data.access_token;
}

export async function getFirebaseAdminAccessToken(config) {
  return getServiceAccessToken(config);
}

export function encodeFirestoreValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeFirestoreValue) } };
  }
  if (typeof value === "object") {
    if (value.__timestampMs !== undefined) {
      return { timestampValue: new Date(value.__timestampMs).toISOString() };
    }
    const fields = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function encodeFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) fields[k] = encodeFirestoreValue(v);
  }
  return fields;
}

export function decodeFirestoreValue(val) {
  if (!val || typeof val !== "object") return undefined;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("timestampValue" in val) return new Date(val.timestampValue).getTime();
  if ("stringValue" in val) return val.stringValue;
  if ("arrayValue" in val) {
    return (val.arrayValue?.values || []).map(decodeFirestoreValue);
  }
  if ("mapValue" in val) {
    return decodeFirestoreFields(val.mapValue?.fields || {});
  }
  return undefined;
}

export function decodeFirestoreFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

export function firestoreDocPath(projectId, collection, docId) {
  const encodedCollection = collection.split("/").map(encodeURIComponent).join("/");
  return `projects/${projectId}/databases/(default)/documents/${encodedCollection}/${encodeURIComponent(docId)}`;
}

export async function firestoreGetDocument(config, collection, docId, transactionId) {
  const token = await getServiceAccessToken(config);
  const baseUrl = `https://firestore.googleapis.com/v1/${firestoreDocPath(config.projectId, collection, docId)}`;
  const url = transactionId ? `${baseUrl}?transaction=${encodeURIComponent(transactionId)}` : baseUrl;

  const response = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });

  if (response.status === 404) {
    return { exists: false, data: null };
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firestore GET error (${response.status}): ${errText.slice(0, 160)}`);
  }

  const doc = await response.json();
  return {
    exists: true,
    name: doc.name,
    data: decodeFirestoreFields(doc.fields || {}),
  };
}

export async function firebaseUpdateAuthEmail(config, uid, email) {
  const token = await getServiceAccessToken(config);
  const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:update", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      localId: uid,
      email,
      returnSecureToken: false,
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firebase Auth update error (${response.status}): ${errText.slice(0, 160)}`);
  }
  return response.json();
}

export async function firebaseSetAuthDisabled(config, uid, disabled) {
  const token = await getServiceAccessToken(config);
  const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:update", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      localId: uid,
      disableUser: disabled,
      returnSecureToken: false,
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firebase Auth status update error (${response.status}): ${errText.slice(0, 160)}`);
  }
  return response.json();
}

export async function firestoreListCollection(config, collectionId) {
  const token = await getServiceAccessToken(config);
  const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents:runQuery`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firestore runQuery error (${response.status}): ${errText.slice(0, 160)}`);
  }

  const rows = await response.json();
  return rows
    .filter((row) => row.document)
    .map((row) => ({
      id: String(row.document.name || "").split("/").pop(),
      data: decodeFirestoreFields(row.document.fields || {}),
    }));
}

export async function firestoreQueryCollection(config, collectionId, filters = []) {
  const token = await getServiceAccessToken(config);
  const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents:runQuery`;
  const fieldFilters = filters.map(({ field, op = "EQUAL", value }) => ({
    fieldFilter: {
      field: { fieldPath: field },
      op,
      value: encodeFirestoreValue(value),
    },
  }));
  const where = fieldFilters.length === 1
    ? fieldFilters[0]
    : fieldFilters.length > 1
      ? { compositeFilter: { op: "AND", filters: fieldFilters } }
      : undefined;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        ...(where ? { where } : {}),
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firestore filtered query error (${response.status}): ${errText.slice(0, 160)}`);
  }

  const rows = await response.json();
  return rows
    .filter((row) => row.document)
    .map((row) => ({
      id: String(row.document.name || "").split("/").pop(),
      data: decodeFirestoreFields(row.document.fields || {}),
    }));
}

export async function firestoreListSubcollection(config, parentDocumentPath, collectionId) {
  const token = await getServiceAccessToken(config);
  const encodedParentPath = parentDocumentPath
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents/${encodedParentPath}:runQuery`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firestore subcollection query error (${response.status}): ${errText.slice(0, 160)}`);
  }

  const rows = await response.json();
  return rows
    .filter((row) => row.document)
    .map((row) => ({
      id: String(row.document.name || "").split("/").pop(),
      data: decodeFirestoreFields(row.document.fields || {}),
    }));
}

export async function firestoreFindUserByEmail(config, email) {
  const emailNormalizado = String(email || "").trim().toLowerCase();
  if (!emailNormalizado) return { exists: false, id: null, data: null };

  const token = await getServiceAccessToken(config);
  const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents:runQuery`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "users" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "email" },
            op: "EQUAL",
            value: { stringValue: emailNormalizado },
          },
        },
        limit: 1,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firestore runQuery error (${response.status}): ${errText.slice(0, 160)}`);
  }

  const rows = await response.json();
  const doc = Array.isArray(rows) ? rows.find((item) => item?.document)?.document : null;
  if (!doc) return { exists: false, id: null, data: null };

  return {
    exists: true,
    id: String(doc.name || "").split("/").pop(),
    data: decodeFirestoreFields(doc.fields || {}),
  };
}

export async function firestoreFindCpfByUid(config, uid) {
  const token = await getServiceAccessToken(config);
  const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents:runQuery`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "cpfs" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "uid" },
            op: "EQUAL",
            value: { stringValue: uid },
          },
        },
        limit: 1,
      },
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Firestore runQuery error (${response.status}): ${errText.slice(0, 160)}`);
  }
  const rows = await response.json();
  const doc = Array.isArray(rows) ? rows.find((item) => item?.document)?.document : null;
  if (!doc) return null;
  const dados = decodeFirestoreFields(doc.fields || {});
  return {
    cpf: String(dados.cpf || "").replace(/\D/g, ""),
    id: String(doc.name || "").split("/").pop(),
  };
}

export async function runFirestoreTransaction(config, handler) {
  const baseRoot = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents`;
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const token = await getServiceAccessToken(config);

    const beginRes = await fetch(`${baseRoot}:beginTransaction`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ options: { readWrite: {} } }),
    });

    if (!beginRes.ok) {
      throw new Error(`Firestore beginTransaction falhou (${beginRes.status}).`);
    }

    const { transaction } = await beginRes.json();
    const writes = [];

    const tx = {
      get: (collection, docId) => firestoreGetDocument(config, collection, docId, transaction),
      set: (collection, docId, data, { exists } = {}) => {
        const write = {
          update: {
            name: firestoreDocPath(config.projectId, collection, docId),
            fields: encodeFirestoreFields(data),
          },
        };
        if (typeof exists === "boolean") {
          write.currentDocument = { exists };
        }
        writes.push(write);
      },
      update: (collection, docId, data) => {
        const fieldPaths = Object.keys(data).filter((k) => data[k] !== undefined);
        writes.push({
          update: {
            name: firestoreDocPath(config.projectId, collection, docId),
            fields: encodeFirestoreFields(data),
          },
          updateMask: { fieldPaths },
          currentDocument: { exists: true },
        });
      },
    };

    try {
      const result = await handler(tx);

      if (writes.length > 0) {
        const commitRes = await fetch(`${baseRoot}:commit`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ transaction, writes }),
        });

        if (commitRes.status === 409 && attempt < maxAttempts) {
          continue;
        }

        if (!commitRes.ok) {
          const errText = await commitRes.text().catch(() => "");
          throw new Error(`Firestore commit falhou (${commitRes.status}): ${errText.slice(0, 160)}`);
        }
      } else {
        await fetch(`${baseRoot}:rollback`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ transaction }),
        }).catch(() => {});
      }

      return result;
    } catch (error) {
      await fetch(`${baseRoot}:rollback`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ transaction }),
      }).catch(() => {});
      throw error;
    }
  }

  throw new Error("Conflito de transação no Firestore. Tente novamente.");
}

async function fetchGooglePublicCerts() {
  const now = Date.now();
  if (cachedCerts && now < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }

  const response = await fetch(CERTS_URL);
  if (!response.ok) {
    throw new Error("Não foi possível obter certificados públicos do Firebase.");
  }

  const cacheControl = response.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = await response.json();

  cachedCerts = {
    certs,
    expiresAt: now + Math.min(Math.max(maxAgeMs, 60_000), 6 * 3600_000),
  };
  return certs;
}

export async function verifyFirebaseIdToken(idToken, projectId) {
  if (typeof idToken !== "string") {
    throw new Error("Token de autenticação ausente.");
  }

  const parts = idToken.trim().split(".");
  if (parts.length !== 3) {
    throw new Error("Token de autenticação malformado.");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header;
  let claims;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString("utf8"));
    claims = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
  } catch {
    throw new Error("Token de autenticação inválido.");
  }

  if (header?.alg !== "RS256" || typeof header?.kid !== "string") {
    throw new Error("Cabeçalho de token não suportado.");
  }

  let certs = await fetchGooglePublicCerts();
  let cert = certs[header.kid];
  if (!cert) {
    cachedCerts = null;
    certs = await fetchGooglePublicCerts();
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error("Chave pública do token não encontrada.");
  }

  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(cert, base64UrlDecode(signatureB64));
  if (!signatureOk) {
    throw new Error("Assinatura do token Firebase inválida.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (claims.aud !== projectId || claims.iss !== expectedIssuer) {
    throw new Error("Token não pertence a este projeto Firebase.");
  }
  if (!claims.sub || typeof claims.sub !== "string" || claims.sub.length > 128) {
    throw new Error("Identificador de usuário inválido no token.");
  }
  if (typeof claims.exp !== "number" || claims.exp <= nowSec) {
    throw new Error("Sessão expirada. Entre novamente.");
  }
  if (typeof claims.iat !== "number" || claims.iat > nowSec + 300) {
    throw new Error("Token emitido no futuro.");
  }

  const email = String(claims.email || "").trim().toLowerCase();
  if (!email.endsWith("@pensi.com.br")) {
    throw new Error("É necessário usar uma conta institucional @pensi.com.br.");
  }

  return {
    uid: claims.sub,
    email,
    emailVerified: Boolean(claims.email_verified),
    provider: claims?.firebase?.sign_in_provider || "",
  };
}
