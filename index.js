import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import QRCode from "qrcode";
import http from "node:http";

let estado = "iniciando";
let qrActual = null;

// Página web para vincular el bot. Con QR_KEY definida, solo abre con ?key=...
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const clave = process.env.QR_KEY;
    if (clave && url.searchParams.get("key") !== clave) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Acceso denegado");
    }

    let contenido = "<p>Conectando con WhatsApp…</p>";
    if (estado === "conectado") {
      contenido = "<p>✅ Bot conectado y listo.</p><p>Escribe <b>.menu</b> en un grupo.</p>";
    } else if (estado === "sesion-cerrada") {
      contenido = "<p>La sesión se cerró desde el teléfono. Borra la carpeta <b>sesion</b> y reinicia el bot.</p>";
    } else if (qrActual) {
      const imagen = await QRCode.toDataURL(qrActual, { width: 280, margin: 2 });
      contenido = `<img src="${imagen}" alt="Código QR" width="280" height="280">
<p>En el teléfono del bot: WhatsApp → <b>Dispositivos vinculados</b> → <b>Vincular un dispositivo</b>.</p>`;
    }

    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="5">
<title>Bot de WhatsApp</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;max-width:360px;margin:40px auto;padding:0 16px;color:#111b21}img{max-width:100%;height:auto}</style>
</head><body><h1>Bot de WhatsApp</h1>${contenido}</body></html>`);
  })
  .listen(process.env.PORT || 8080, "0.0.0.0");

async function iniciarBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./sesion");

  // WhatsApp rechaza (error 405) las versiones antiguas del protocolo
  const { version } = await fetchLatestWaWebVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" })
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      qrActual = qr;
      estado = "esperando-qr";
      console.log("Escanea este QR con el WhatsApp del número del bot:");
      qrcode.generate(qr, { small: true });
    }

    if (connection === "open") {
      qrActual = null;
      estado = "conectado";
      console.log("✅ Bot conectado y listo.");
    }

    if (connection === "close") {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      const reconectar = codigo !== DisconnectReason.loggedOut;
      qrActual = null;
      estado = reconectar ? "iniciando" : "sesion-cerrada";
      console.log("⚠️ Conexión cerrada. Reconectando:", reconectar);
      if (reconectar) setTimeout(iniciarBot, 3000);
    }
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe) return;

    const jid = msg.key.remoteJid;
    const esGrupo = jid.endsWith("@g.us");
    if (!esGrupo) return;

    const texto = (
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      ""
    )
      .trim()
      .toLowerCase();

    if (![".cerrar", ".abrir", ".menu"].includes(texto)) return;

    const remitente = msg.key.participant;
    const metadata = await sock.groupMetadata(jid);
    const participante = metadata.participants.find((p) => p.id === remitente);
    const esAdmin =
      participante?.admin === "admin" || participante?.admin === "superadmin";

    if (!esAdmin) {
      await sock.sendMessage(jid, {
        text: "⛔ Solo los administradores pueden usar estos comandos."
      });
      return;
    }

    if (texto === ".menu") {
      await sock.sendMessage(jid, {
        text: "📋 *Comandos del grupo:*\n• *.cerrar* — Solo admins escriben\n• *.abrir* — Todos escriben"
      });
  } else if (texto === ".cerrar") {
  await sock.groupSettingUpdate(jid, "announcement");
  await sock.sendMessage(jid, {
    text: "🔒 Grupo cerrado. Solo administradores pueden enviar mensajes."
  });
    } else if (texto === ".abrir") {
      await sock.groupSettingUpdate(jid, "not_announcement");
      await sock.sendMessage(jid, {
        text: "🔓 Grupo abierto. Todos pueden enviar mensajes."
      });
    }
  });
}

iniciarBot();
