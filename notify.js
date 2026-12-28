const admin = require("firebase-admin");

const APP_URL = "https://jona593ec.github.io/streamcontrol/";

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error("Falta el secreto FIREBASE_SERVICE_ACCOUNT en GitHub.");
  process.exit(1);
}

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

function getEcuadorToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function getPlatformName(platforms, id) {
  const found = (platforms || []).find((p) => p.id === id);
  return found ? found.name : (id || "Streaming");
}

function formatList(items, max = 3) {
  const sample = items.slice(0, max).join(", ");
  const extra = items.length > max ? ` y ${items.length - max} más` : "";
  return `${sample}${extra}`;
}

async function run() {
  const today = getEcuadorToday();
  console.log("Revisando vencimientos para fecha (Ecuador):", today);

  const snap = await db.collection("streamcontrol").get();
  if (snap.empty) {
    console.log("No hay documentos en la colección streamcontrol.");
    return;
  }

  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const tokens = Array.isArray(data.fcmTokens) ? [...new Set(data.fcmTokens.filter(Boolean))] : [];
    if (tokens.length === 0) {
      console.log(`Usuario ${docSnap.id} sin tokens de notificación registrados.`);
      continue;
    }

    const platforms = data.platforms || [];
    const accounts = data.accounts || [];

    const dueToday = [];
    const overdue = [];
    const providerToday = [];
    const providerOverdue = [];

    for (const acc of accounts) {
      const platName = getPlatformName(platforms, acc.platformId);
      const accLabel = acc.email || acc.provider || "Cuenta";

      if (acc.providerCutoff) {
        if (acc.providerCutoff === today) {
          providerToday.push(`${platName} (${accLabel})`);
        } else if (acc.providerCutoff < today) {
          providerOverdue.push(`${platName} (${accLabel})`);
        }
      }

      for (const slot of (acc.slots || [])) {
        if (!slot || !slot.occupied || !slot.expiresAt) continue;
        const itemLabel = `${platName} - ${slot.clientName}`;
        if (slot.expiresAt === today) {
          dueToday.push(itemLabel);
        } else if (slot.expiresAt < today) {
          overdue.push(itemLabel);
        }
      }
    }

    const totalAlerts = dueToday.length + overdue.length + providerToday.length + providerOverdue.length;
    if (totalAlerts === 0) {
      console.log(`Usuario ${docSnap.id}: sin vencimientos hoy.`);
      continue;
    }

    const lines = [];
    if (dueToday.length > 0) {
      lines.push(`Hoy (${dueToday.length}): ${formatList(dueToday)}`);
    }
    if (overdue.length > 0) {
      lines.push(`Vencidos (${overdue.length}): ${formatList(overdue)}`);
    }
    if (providerToday.length > 0) {
      lines.push(`Prov. hoy (${providerToday.length}): ${formatList(providerToday, 2)}`);
    }
    if (providerOverdue.length > 0) {
      lines.push(`Prov. vencido (${providerOverdue.length}): ${formatList(providerOverdue, 2)}`);
    }

    const title = dueToday.length > 0
      ? `StreamControl: ${dueToday.length} cliente(s) caducan hoy`
      : overdue.length > 0
        ? `StreamControl: ${overdue.length} cliente(s) vencido(s)`
        : `StreamControl: ${providerToday.length + providerOverdue.length} proveedor(es) por renovar`;

    const body = lines.join("\n");

    const response = await admin.messaging().sendEachForMulticast({
      tokens,
      webpush: {
        notification: {
          title,
          body,
          icon: `${APP_URL}icon-192.png`,
          badge: `${APP_URL}icon-192.png`
        },
        fcmOptions: {
          link: APP_URL
        }
      }
    });

    console.log(`Enviadas: ${response.successCount} | Fallidas: ${response.failureCount}`);

    const validTokens = [];
    response.responses.forEach((res, i) => {
      if (res.success) {
        validTokens.push(tokens[i]);
      } else {
        const code = res.error?.code || "";
        console.log("Error en token:", code);
        if (code !== "messaging/registration-token-not-registered" && code !== "messaging/invalid-registration-token") {
          validTokens.push(tokens[i]);
        }
      }
    });

    if (validTokens.length !== tokens.length) {
      await docSnap.ref.update({ fcmTokens: validTokens });
      console.log("Tokens inválidos limpiados de Firestore.");
    }
  }
}

run().catch((err) => {
  console.error("Error ejecutando notify.js:", err);
  process.exit(1);
});
