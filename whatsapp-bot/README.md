# Tantrata Free Local WhatsApp Bot

Automatically sends Invoice PDFs and summary captions via WhatsApp Web using `whatsapp-web.js` (`LocalAuth` saves your session so you only scan the QR code once).

## Setup
```bash
cd whatsapp-bot
npm install
npm start
```

1. Scan the QR code shown in the terminal with your WhatsApp app (**Linked Devices → Link a Device**).
2. In `backend/.env`, add:
```env
WHATSAPP_PROVIDER=bot
WHATSAPP_BOT_URL=http://127.0.0.1:3001
```
3. Restart `php artisan serve` (if running) and click **Send Both** inside any Invoice Preview modal.
