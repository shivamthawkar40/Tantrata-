const express = require('express');
const cors = require('cors');
const qrcode = require('qrcode-terminal');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');

const PORT = Number(process.env.PORT || 3001);
const HOST = '127.0.0.1';

let isReady = false;
let lastQr = null;

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: './.wwebjs_auth' }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  },
});

client.on('qr', (qr) => {
  lastQr = qr;
  isReady = false;
  console.log('\n[Tantrata WhatsApp Bot] Scan this QR code once with WhatsApp:');
  qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
  isReady = true;
  lastQr = null;
  console.log(`[Tantrata WhatsApp Bot] Ready! Listening on http://${HOST}:${PORT}`);
});

client.on('auth_failure', (msg) => {
  isReady = false;
  console.error('[Tantrata WhatsApp Bot] Auth failure:', msg);
});

client.on('disconnected', (reason) => {
  isReady = false;
  console.warn('[Tantrata WhatsApp Bot] Disconnected:', reason);
});

function sanitizePhone(raw) {
  let digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits.length >= 11 ? digits : null;
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/status', (_req, res) => {
  res.json({
    ok: true,
    ready: isReady,
    qr_needed: !isReady && Boolean(lastQr),
  });
});

app.post('/send-invoice', async (req, res) => {
  if (!isReady) {
    return res.status(503).json({
      sent: false,
      message: 'WhatsApp bot is not ready yet. Scan the QR code in the whatsapp-bot terminal.',
    });
  }

  const { phone, message, pdf_base64, filename } = req.body || {};
  const normalized = sanitizePhone(phone);
  if (!normalized) {
    return res.status(422).json({ sent: false, message: 'Invalid recipient phone number.' });
  }

  const chatId = `${normalized}@c.us`;
  const caption = String(message || 'Invoice from Tantrata Solution Pvt. Ltd.');
  const safeName = String(filename || 'Invoice.pdf').replace(/[^a-zA-Z0-9._-]+/g, '_');

  try {
    if (pdf_base64) {
      const cleanBase64 = String(pdf_base64).includes(',')
        ? String(pdf_base64).split(',')[1]
        : String(pdf_base64);
      const media = new MessageMedia('application/pdf', cleanBase64, safeName);
      await client.sendMessage(chatId, media, { caption });
    } else {
      await client.sendMessage(chatId, caption);
    }

    return res.json({
      sent: true,
      to: normalized,
      message: 'Invoice sent automatically via WhatsApp.',
    });
  } catch (err) {
    console.error('[Tantrata WhatsApp Bot] Send error:', err?.message || err);
    return res.status(500).json({
      sent: false,
      message: err?.message || 'Failed to send WhatsApp message.',
    });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`[Tantrata WhatsApp Bot] Starting on http://${HOST}:${PORT} ...`);
});

client.initialize();
