import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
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
      console.log("Escanea este QR con el WhatsApp del número del bot:");
      qrcode.generate(qr, { small: true });
    }

    if (connection === "open") {
      console.log("✅ Bot conectado y listo.");
    }

    if (connection === "close") {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      const reconectar = codigo !== DisconnectReason.loggedOut;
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
