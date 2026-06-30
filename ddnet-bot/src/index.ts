import { Telegraf, Markup } from 'telegraf';
import fs from 'fs';
import path from 'path';

// ==========================
// ====== Настройки ========
// ==========================

const bot = new Telegraf('8422536551:AAEo54f3g4IPgp3kuBGXA6GhwfJtOKWHPmU');

const adminChannelId = -1003611579067;
const ADMIN_ID = 6407033787;
const CLAN_TAG = 'ɴxᴛ';
const DATA_FILE = path.join(__dirname, '..', 'clan_data.json');

// ==========================
// ====== Типы =============
// ==========================

interface Session {
  telegram: string;
  hours?: number;
  modes?: string[];
  gameNick?: string;
}

// ==========================
// ====== Хранилища ========
// ==========================

let sessions: Record<string, Session> = {};
let acceptedUsers: Record<string, true> = {};
let playerIds: Record<string, string> = {};

// ==========================
// ====== Загрузка данных =====
if (fs.existsSync(DATA_FILE)) {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    acceptedUsers = data.acceptedUsers || {};
    playerIds = data.playerIds || {};
  } catch {
    console.log('Ошибка чтения JSON, создаём новый файл');
  }
}

// ==========================
// ====== Сохранение данных =====
const saveData = () => {
  fs.writeFileSync(DATA_FILE, JSON.stringify({ acceptedUsers, playerIds }, null, 2));
};

// ==========================
// ====== Команда /start =====
bot.start(ctx => {
  const id = ctx.from!.id.toString();

  if (acceptedUsers[id]) {
    ctx.reply('Ты уже в клане ✅', Markup.inlineKeyboard([Markup.button.callback('Клан тэг', 'clan_tag')]));
    return;
  }

  ctx.reply('Привет! Это бот клана NoNexistent!✅\nНажми Вступить',
    Markup.inlineKeyboard([Markup.button.callback('Вступить', 'Join')])
  );
});

// ==========================
// ====== Команда /tag =====
bot.command('tag', ctx => {
  const id = ctx.from!.id.toString();
  if (!acceptedUsers[id]) return ctx.reply('❌ Ты не в клане');
  ctx.reply(`Твой клан тэг: ${CLAN_TAG}`);
});

// ==========================
// ====== Кнопка "Клан тэг" =====
bot.action('clan_tag', ctx => {
  const id = ctx.from!.id.toString();
  if (!acceptedUsers[id]) return ctx.answerCbQuery('Ты не в клане', { show_alert: true });
  ctx.answerCbQuery();
  ctx.reply(`Твой клан тэг: ${CLAN_TAG}`);
});

// ==========================
// ====== Кнопка "Вступить" =====
bot.action('Join', async ctx => {
  const id = ctx.from!.id.toString();
  const telegramName = ctx.from!.username || ctx.from!.first_name;

  if (acceptedUsers[id]) return ctx.answerCbQuery('Ты уже в клане ✅', { show_alert: true });
  if (sessions[id]) return ctx.answerCbQuery('Заявка уже заполняется ⏳');

  sessions[id] = { telegram: telegramName };
  await ctx.answerCbQuery();
  await ctx.reply('Сколько часов ты провёл в игре? ');
});

// ==========================
// ====== Выбор режимов =====
bot.action(/mode_(.+)/, async ctx => {
  const id = ctx.from!.id.toString();
  const s = sessions[id];
  if (!s) return;

  const mode = ctx.match[1];

  if (mode === 'Done') {
    if (!s.modes?.length) return ctx.answerCbQuery('Выбери хотя бы один режим', { show_alert: true });
    return ctx.reply('Введи ник в игре 🎮');
  }

  s.modes = s.modes || [];
  s.modes.includes(mode) ? s.modes = s.modes.filter(m => m !== mode) : s.modes.push(mode);

  ctx.answerCbQuery(`Выбрано: ${s.modes.join(', ')}`);
});

// ==========================
// ====== Обработка текста =====
bot.on('text', async ctx => {
  const id = ctx.from!.id.toString();
  const s = sessions[id];

  // --- /kick только для админа ---
  if (ctx.from!.id === ADMIN_ID && ctx.message.text.startsWith('/kick ')) {
    const pid = ctx.message.text.split(' ')[1];
    const uid = Object.keys(playerIds).find(k => playerIds[k] === pid);
    if (!uid) return ctx.reply('❌ Игрок с таким ID не найден');

    delete acceptedUsers[uid];
    delete playerIds[uid];
    saveData();

    await bot.telegram.sendMessage(uid, '❌ Ты был исключён из клана');
    return ctx.reply(`Игрок с ID ${pid} кикнут ✅`);
  }

  // --- /message для всех или конкретного игрока ---
  if (ctx.from!.id === ADMIN_ID && ctx.message.text.startsWith('/message')) {
    const args = ctx.message.text.replace(/^\/message\s+/, '').trim();
    if (!args) return ctx.reply('❌ Укажи сообщение после команды');

    const parts = args.split(' ');
    const maybeId = parts[0];
    const messageText = parts.slice(1).join(' ');

    if (/^\d{6}$/.test(maybeId) && messageText) {
      // Отправляем конкретному игроку
      const uid = Object.keys(playerIds).find(k => playerIds[k] === maybeId);
      if (!uid) return ctx.reply('❌ Игрок с таким ID не найден');
      await bot.telegram.sendMessage(uid, messageText);
      return ctx.reply(`✅ Сообщение отправлено игроку с ID ${maybeId}`);
    } else {
      // Отправляем всем
      for (const uid of Object.keys(acceptedUsers)) {
        await bot.telegram.sendMessage(uid, args);
      }
      return ctx.reply('✅ Сообщение отправлено всем игрокам');
    }
  }

  if (!s) return;

  // --- Ввод часов ---
  if (!s.hours) {
    const h = parseInt(ctx.message.text);
    if (isNaN(h)) return ctx.reply('Напиши число, например: 100');
    s.hours = h;

    return ctx.reply('Выбери режимы и нажми «Готово»', Markup.inlineKeyboard([
      ['FNG', 'Block'].map(m => Markup.button.callback(m, 'mode_' + m)),
      ['KoG', 'Race'].map(m => Markup.button.callback(m, 'mode_' + m)),
      [Markup.button.callback('Готово', 'mode_Done')]
    ]));
  }

  // --- Ввод ника ---
  if (!s.gameNick) {
    s.gameNick = ctx.message.text;
    ctx.reply('Прикрепи видео-демку 🎥');
  }
});

// ==========================
// ====== Видео / Демка =====
bot.on(['video', 'document'], async ctx => {
  const id = ctx.from!.id.toString();
  const s = sessions[id];
  if (!s?.gameNick) return;

  let fileId: string | undefined;
  if ('video' in ctx.message && ctx.message.video) fileId = ctx.message.video.file_id;
  else if ('document' in ctx.message && ctx.message.document?.mime_type?.startsWith('video/')) fileId = ctx.message.document.file_id;

  if (!fileId) return ctx.reply('Прикрепи именно видео 🎥');

  delete sessions[id];

  await bot.telegram.sendVideo(adminChannelId, fileId, {
    caption: `Новая заявка:\nTelegram: ${s.telegram}\nЧасы: ${s.hours}\nРежимы: ${s.modes?.join(', ')}\nНик: ${s.gameNick}`,
    reply_markup: Markup.inlineKeyboard([
      [Markup.button.callback('Принять', `accept_${id}`), Markup.button.callback('Отклонить', `reject_${id}`)]
    ]).reply_markup
  });

  ctx.reply('Заявка отправлена ⏳');
});

// ==========================
// ====== Принятие / Отклонение =====
bot.action(/(accept|reject)_(.+)/, async ctx => {
  const [action, id] = [ctx.match[1], ctx.match[2]];
  let pid = playerIds[id];

  if (action === 'accept') {
    if (!pid) pid = Math.floor(100000 + Math.random() * 900000).toString();
    playerIds[id] = pid;
    acceptedUsers[id] = true;
    saveData();

    await bot.telegram.sendMessage(id, `✅ Ты принят в клан\nТвой личный ID: ${pid}`);
    await bot.telegram.sendMessage(adminChannelId, `Игрок принят ✅\nTelegram: ${ctx.from!.username || ctx.from!.first_name}\nID игрока: ${pid}`);
  } else {
    await bot.telegram.sendMessage(id, '❌ Заявка отклонена');
  }

  await ctx.editMessageReplyMarkup(undefined);
  await ctx.answerCbQuery('Готово');
});

// ==========================
// ====== Запуск бота =======
bot.launch();
console.log('Заебок');
