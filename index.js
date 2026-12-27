import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import QRCode from "qrcode";
import http from "node:http";
import { rm } from "node:fs/promises";

let estado = "iniciando";
let qrActual = null;
let codigoActual = null;
let socketActual = null;

// Lee el número del formulario y pide a WhatsApp el código de 8 caracteres
async function pedirCodigo(req) {
  let cuerpo = "";
  for await (const parte of req) {
    cuerpo += parte;
    if (cuerpo.length > 1000) return "Número no válido.";
  }
  const numero = (new URLSearchParams(cuerpo).get("numero") || "").replace(/\D/g, "");
  if (numero.length < 8 || numero.length > 15) {
    return "Escribe el número completo, con código de país.";
  }
  if (estado !== "esperando-qr") {
    return "WhatsApp todavía no está listo. Intenta de nuevo en unos segundos.";
  }
  try {
    const codigo = await socketActual.requestPairingCode(numero);
    codigoActual = codigo.match(/.{1,4}/g).join("-");
    console.log("Código de vinculación:", codigoActual);
  } catch (error) {
    console.error("Error al pedir el código:", error.message);
    return "No se pudo generar el código. Intenta de nuevo.";
  }
}

// Página web para vincular el bot. Con QR_KEY definida, solo abre con ?key=...
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const clave = process.env.QR_KEY;
    if (clave && url.searchParams.get("key") !== clave) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Acceso denegado");
    }

    const conCodigo = url.searchParams.get("modo") === "codigo";
    const sufijo = clave ? `&key=${encodeURIComponent(clave)}` : "";

    let error;
    if (req.method === "POST") {
      error = await pedirCodigo(req);
      if (!error) {
        res.writeHead(303, { Location: `?modo=codigo${sufijo}` });
        return res.end();
      }
    }

    let contenido = "<p>Conectando con WhatsApp…</p>";
    let refrescar = true;
    if (estado === "conectado") {
      contenido = "<p>✅ Bot conectado y listo.</p><p>Escribe <b>.menu</b> en un grupo.</p>";
    } else if (estado === "sesion-cerrada") {
      contenido = "<p>La sesión se cerró desde el teléfono. Borra la carpeta <b>sesion</b> y reinicia el bot.</p>";
    } else if (conCodigo && codigoActual) {
      contenido = `<p class="codigo">${codigoActual}</p>
<p>En el teléfono del bot: WhatsApp → <b>Dispositivos vinculados</b> → <b>Vincular un dispositivo</b> → <b>Vincular con número de teléfono</b>.</p>`;
    } else if (conCodigo) {
      // Sin refresco automático para no borrar lo que se está escribiendo
      refrescar = false;
      contenido = `${error ? `<p class="error">${error}</p>` : ""}
<form method="post">
<label for="numero">Número del bot, con código de país (México: 521 y 10 dígitos)</label>
<input id="numero" name="numero" type="tel" inputmode="numeric" placeholder="5215512345678" required>
<button>Crear código</button>
</form>
<p><a href="?${sufijo.slice(1)}">Usar código QR</a></p>`;
    } else if (qrActual) {
      const imagen = await QRCode.toDataURL(qrActual, { width: 280, margin: 2 });
      contenido = `<img src="${imagen}" alt="Código QR" width="280" height="280">
<p>En el teléfono del bot: WhatsApp → <b>Dispositivos vinculados</b> → <b>Vincular un dispositivo</b>.</p>
<p><a href="?modo=codigo${sufijo}">Vincular con un código en vez del QR</a></p>`;
    }

    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${refrescar ? '<meta http-equiv="refresh" content="5">' : ""}
<title>Bot de WhatsApp</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;max-width:360px;margin:40px auto;padding:0 16px;color:#111b21}img{max-width:100%;height:auto}input,button{box-sizing:border-box;width:100%;font:inherit;padding:12px;margin-top:12px;border-radius:8px;border:1px solid #8696a0}button{background:#008069;border-color:#008069;color:#fff}.codigo{font:700 2.2rem monospace;letter-spacing:2px}.error{color:#b3261e}</style>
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
  socketActual = sock;

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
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
      // Un código pedido y no usado deja la sesión a medias: se borra
      const aMedias = !state.creds.account && Boolean(state.creds.me);
      const reconectar = aMedias || codigo !== DisconnectReason.loggedOut;
      qrActual = null;
      codigoActual = null;
      estado = reconectar ? "iniciando" : "sesion-cerrada";
      console.log("⚠️ Conexión cerrada. Reconectando:", reconectar);
      if (aMedias) await rm("./sesion", { recursive: true, force: true });
      if (reconectar) setTimeout(iniciarBot, 3000);
    }
  });

  const atenderMensaje = async ({ messages }) => {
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
  };

  // Un error al atender un mensaje no debe tumbar el bot
  sock.ev.on("messages.upsert", async (evento) => {
    try {
      await atenderMensaje(evento);
    } catch (error) {
      console.error("Error al atender un mensaje:", error.message);
      const jid = evento.messages[0]?.key?.remoteJid;
      if (jid && error.message === "not-authorized") {
        await sock
          .sendMessage(jid, { text: "⚠️ Hazme administrador del grupo para usar este comando." })
          .catch(() => {});
      }
    }
  });
}

iniciarBot();
