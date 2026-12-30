<?php

return [
    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'tantrata' => [
        'upi_id' => env('COMPANY_UPI_ID', 'tantrata@upi'),
    ],

    'whatsapp' => [
        'provider' => env('WHATSAPP_PROVIDER', ''),
        'bot_url' => env('WHATSAPP_BOT_URL', 'http://127.0.0.1:3001'),
        'token' => env('WHATSAPP_TOKEN', ''),
        'phone_id' => env('WHATSAPP_PHONE_ID', ''),
        'api_version' => env('WHATSAPP_API_VERSION', 'v21.0'),
        'twilio_sid' => env('TWILIO_SID', ''),
        'twilio_token' => env('TWILIO_TOKEN', ''),
        'twilio_from' => env('TWILIO_WHATSAPP_FROM', ''),
        'ultramsg_instance' => env('ULTRAMSG_INSTANCE_ID', ''),
        'ultramsg_token' => env('ULTRAMSG_TOKEN', ''),
    ],
];
