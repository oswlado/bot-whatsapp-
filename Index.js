const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

// Advertencias (se borran si reinicias el bot)
const advertencias = {};

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    }
});

client.on('qr', (qr) => {
    console.log('Escanea este QR con WhatsApp:');
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('✅ Bot conectado y listo');
});

client.on('message', async (msg) => {
    // Solo responde en grupos (funciona en TODOS los grupos)
    if (!msg.from.includes('@g.us')) return;

    const texto = msg.body.toLowerCase().trim();
    const chat = await msg.getChat();
    const autor = msg.author || msg.from;
    const mencion = msg.mentionedIds;

    // ======================
    // COMANDO MENÚ
    // ======================
    if (texto === '!menu' || texto === '!ayuda' || texto === '!comandos' || texto === '!help') {
        await msg.reply(
`🌸 *MENÚ DE COMANDOS - Clan Sakuras L.I.D* 🌸

*Comandos de Moderación* (Solo Administradores):

*!ban @usuario*
→ Expulsa a una persona del grupo

*!closed* o *!cerrar*
→ Cierra el grupo (solo admins pueden escribir)

*!open* o *!abrir*
→ Abre el grupo (todos pueden escribir)

*!warn @usuario [motivo]*
→ Da una advertencia a un usuario
Ejemplo: !warn @usuario Falta de respeto

*!advertencias @usuario*
→ Muestra cuántas advertencias tiene una persona

────────────────────
*Otros comandos:*

*!menu*
→ Muestra este menú de comandos

_El bot funciona en todos los grupos del clan._`
        );
    }

    // !ban @usuario
    else if (texto.startsWith('!ban')) {
        const isAdmin = chat.participants.find(p => p.id._serialized === autor)?.isAdmin;
        if (!isAdmin) return msg.reply('❌ Solo los administradores pueden usar este comando.');

        if (mencion.length === 0) {
            return msg.reply('⚠️ Debes mencionar a la persona.\nEjemplo: !ban @usuario');
        }

        try {
            await chat.removeParticipants(mencion);
            await msg.reply('✅ Usuario baneado correctamente.');
        } catch (error) {
            await msg.reply('❌ No pude banear al usuario. El bot debe ser administrador.');
        }
    }

    // !closed / !cerrar
    else if (texto === '!closed' || texto === '!cerrar') {
        const isAdmin = chat.participants.find(p => p.id._serialized === autor)?.isAdmin;
        if (!isAdmin) return msg.reply('❌ Solo los administradores pueden usar este comando.');

        try {
            await chat.setMessagesAdminsOnly(true);
            await msg.reply('🔒 Grupo cerrado. Solo los administradores pueden escribir.');
        } catch (error) {
            await msg.reply('❌ Error al cerrar el grupo. El bot debe ser administrador.');
        }
    }

    // !open / !abrir
    else if (texto === '!open' || texto === '!abrir') {
        const isAdmin = chat.participants.find(p => p.id._serialized === autor)?.isAdmin;
        if (!isAdmin) return msg.reply('❌ Solo los administradores pueden usar este comando.');

        try {
            await chat.setMessagesAdminsOnly(false);
            await msg.reply('🔓 Grupo abierto. Todos pueden escribir.');
        } catch (error) {
            await msg.reply('❌ Error al abrir el grupo. El bot debe ser administrador.');
        }
    }

    // !warn / !advertencia
    else if (texto.startsWith('!warn') || texto.startsWith('!advertencia')) {
        const isAdmin = chat.participants.find(p => p.id._serialized === autor)?.isAdmin;
        if (!isAdmin) return msg.reply('❌ Solo los administradores pueden dar advertencias.');

        if (mencion.length === 0) {
            return msg.reply('⚠️ Debes mencionar a la persona.\nEjemplo: !warn @usuario motivo');
        }

        const usuario = mencion[0];
        const motivo = msg.body.split(' ').slice(2).join(' ') || 'Sin motivo';

        if (!advertencias[usuario]) advertencias[usuario] = [];
        advertencias[usuario].push({
            motivo,
            fecha: new Date().toLocaleString('es-MX')
        });

        const total = advertencias[usuario].length;

        await msg.reply(
            `⚠️ *Advertencia*\n` +
            `Usuario: @${usuario.split('@')[0]}\n` +
            `Motivo: ${motivo}\n` +
            `Total: *${total}*`
        );

        if (total >= 3) {
            await msg.reply(`🚨 Este usuario ya tiene *${total} advertencias*.`);
        }
    }

    // !advertencias
    else if (texto.startsWith('!advertencias')) {
        if (mencion.length === 0) {
            return msg.reply('⚠️ Debes mencionar a la persona.\nEjemplo: !advertencias @usuario');
        }

        const usuario = mencion[0];
        const lista = advertencias[usuario] || [];

        if (lista.length === 0) {
            return msg.reply('✅ Este usuario no tiene advertencias.');
        }

        let textoAdv = `📋 *Advertencias de* @${usuario.split('@')[0]}\n\n`;
        lista.forEach((adv, i) => {
            textoAdv += `*${i + 1}.* ${adv.motivo}\n📅 ${adv.fecha}\n\n`;
        });

        await msg.reply(textoAdv);
    }
});

client.initialize();
