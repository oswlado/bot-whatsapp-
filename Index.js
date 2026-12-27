import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason
} from "@whiskeysockets/baileys";
import pino from "pino";
async function iniciarBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./sesion");

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" })
  });
calcetin.ev.on("conexión.actualizar", async (actualizar) => {
  const { conexión } = actualizar;
  if (conexión === "abierto" && !calcetin.authState.creds.registered) {
    const telefono = "521XXXXXXXXXX"; // Tu número a 10 dígitos con código de país
    try {
      const código = await calcetin.requestPairingCode(telefono);
      console.log("Tu código de vinculación es:", código);
    } catch (error) {
      console.error("Error al pedir el código:", error);
    }
  }
});
  
  sock.ev.on("creds.update", saveCreds);
sock.ev.on("connection.update", async (update) => {
const { connection, lastDisconnect } = update;
if (connection === "open") {
console.log("✅ Bot conectado y listo.");
}
});                                  
    if (connection === "open") {
      console.log("✅ Bot conectado y listo.");
    }

    if (connection === "close") {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      const reconectar = codigo !== DisconnectReason.loggedOut;
      console.log("⚠️ Conexión cerrada. Reconectando:", reconectar);
      if (reconectar) iniciarBot();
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
