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

    for (const acc of accounts) {
      const platName = getPlatformName(platforms, acc.platformId);
      if (acc.providerCutoff === today) {
        providerToday.push(`${platName} (${acc.provider || acc.email || "Prov."})`);
      }
      for (const slot of (acc.slots || [])) {
        if (!slot || !slot.occupied || !slot.expiresAt) continue;
        if (slot.expiresAt === today) {
          dueToday.push(`${platName} - ${slot.clientName}`);
        } else if (slot.expiresAt < today) {
          overdue.push(`${platName} - ${slot.clientName}`);
        }
      }
    }

    if (dueToday.length === 0 && overdue.length === 0 && providerToday.length === 0) {
      console.log(`Usuario ${docSnap.id}: sin vencimientos hoy.`);
      continue;
    }

    const parts = [];
    if (dueToday.length > 0) {
      const sample = dueToday.slice(0, 4).join(", ");
      const extra = dueToday.length > 4 ? ` y ${dueToday.length - 4} más` : "";
      parts.push(`Caducan hoy (${dueToday.length}): ${sample}${extra}.`);
    }
    if (overdue.length > 0) {
      parts.push(`Vencidos pendientes: ${overdue.length}.`);
    }
    if (providerToday.length > 0) {
      parts.push(`Proveedor vence hoy: ${providerToday.slice(0, 2).join(", ")}.`);
    }

    const title = dueToday.length > 0
      ? `StreamControl: ${dueToday.length} cuenta(s) caducan hoy`
      : providerToday.length > 0
        ? `StreamControl: ${providerToday.length} proveedor(es) vencen hoy`
        : `StreamControl: ${overdue.length} cuenta(s) vencidas`;

    const body = parts.join(" ");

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

    // Limpiar tokens caducados automáticamente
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
