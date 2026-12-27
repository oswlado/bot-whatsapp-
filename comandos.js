import { jidNormalizedUser, normalizeMessageContent } from "@whiskeysockets/baileys";

// Advertencias (se borran si reinicias el bot)
const advertencias = {};

const AYUDA =
  "*🌸 Comandos - Clan Sakuras L.I.D*\n\n" +
  "*!ban @usuario* → Expulsa del grupo\n" +
  "*!closed* / *!cerrar* → Cierra el grupo\n" +
  "*!open* / *!abrir* → Abre el grupo\n" +
  "*!warn @usuario [motivo]* → Da advertencia\n" +
  "*!advertencias @usuario* → Ver advertencias\n" +
  "*!ayuda* → Lista de comandos\n\n" +
  "_Solo admins pueden usar ban, closed, open y warn._";

const SOLO_ADMINS = ["!ban", "!closed", "!cerrar", "!open", "!abrir", "!warn", "!advertencia"];
const COMANDOS = [...SOLO_ADMINS, "!advertencias", "!ayuda", "!help"];

export async function manejarMensaje(sock, msg) {
  const jid = msg.key.remoteJid;
  // Solo responde en grupos, y no a sus propios mensajes
  if (!msg.message || msg.key.fromMe || !jid?.endsWith("@g.us")) return;

  const contenido = normalizeMessageContent(msg.message);
  const original = (contenido?.conversation || contenido?.extendedTextMessage?.text || "").trim();
  const partes = original.split(/\s+/);
  // Se compara la primera palabra completa: !advertencias no es !advertencia
  const comando = partes[0].toLowerCase();
  if (!COMANDOS.includes(comando)) return;

  const responder = (text, mentions = []) =>
    sock.sendMessage(jid, { text, mentions }, { quoted: msg });

  if (comando === "!ayuda" || comando === "!help") return responder(AYUDA);

  if (SOLO_ADMINS.includes(comando)) {
    const autor = jidNormalizedUser(msg.key.participant);
    const { participants } = await sock.groupMetadata(jid);
    const esAdmin = participants.find((p) =>
      [p.id, p.lid, p.jid].includes(autor)
    )?.admin;
    if (!esAdmin) return responder("❌ Solo los administradores pueden usar este comando.");
  }

  if (comando === "!closed" || comando === "!cerrar") {
    try {
      await sock.groupSettingUpdate(jid, "announcement");
    } catch {
      return responder("❌ Error al cerrar el grupo. El bot debe ser administrador.");
    }
    return responder("🔒 Grupo cerrado. Solo los administradores pueden escribir.");
  }

  if (comando === "!open" || comando === "!abrir") {
    try {
      await sock.groupSettingUpdate(jid, "not_announcement");
    } catch {
      return responder("❌ Error al abrir el grupo. El bot debe ser administrador.");
    }
    return responder("🔓 Grupo abierto. Todos pueden escribir.");
  }

  // Los comandos restantes necesitan una mención
  const mencionados = contenido.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  if (mencionados.length === 0) {
    const ejemplo = comando === "!advertencia" ? "!warn" : comando;
    const motivo = ejemplo === "!warn" ? " motivo" : "";
    return responder(`⚠️ Debes mencionar a la persona.\nEjemplo: ${ejemplo} @usuario${motivo}`);
  }

  if (comando === "!ban") {
    try {
      const resultado = await sock.groupParticipantsUpdate(jid, mencionados, "remove");
      if (resultado.some((r) => r.status !== "200")) throw new Error("no expulsado");
    } catch {
      return responder("❌ No pude banear al usuario. El bot debe ser administrador.");
    }
    return responder("✅ Usuario baneado correctamente.");
  }

  const usuario = mencionados[0];
  const nombre = `@${usuario.split("@")[0]}`;
  const clave = `${jid}:${usuario}`;

  if (comando === "!advertencias") {
    const lista = advertencias[clave] ?? [];
    if (lista.length === 0) return responder("✅ Este usuario no tiene advertencias.");
    const detalle = lista
      .map((adv, i) => `*${i + 1}.* ${adv.motivo}\n📅 ${adv.fecha}`)
      .join("\n\n");
    return responder(`📋 *Advertencias de* ${nombre}\n\n${detalle}`, [usuario]);
  }

  // !warn / !advertencia
  const motivo = partes.slice(2).join(" ") || "Sin motivo";
  (advertencias[clave] ??= []).push({ motivo, fecha: new Date().toLocaleString("es-MX") });
  const total = advertencias[clave].length;

  await responder(
    `⚠️ *Advertencia*\nUsuario: ${nombre}\nMotivo: ${motivo}\nTotal: *${total}*`,
    [usuario]
  );
  if (total >= 3) await responder(`🚨 Este usuario ya tiene *${total} advertencias*.`);
}
