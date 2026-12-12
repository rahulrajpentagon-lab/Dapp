<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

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

    'cashfree' => [
        'app_id' => env('CASHFREE_APP_ID'),
        'secret_key' => env('CASHFREE_SECRET_KEY'),
        // sandbox | production
        'env' => env('CASHFREE_ENV', 'sandbox'),
        'api_version' => env('CASHFREE_API_VERSION', '2023-08-01'),
        'allow_demo' => (bool) env('CASHFREE_ALLOW_DEMO', false),
    ],

    'razorpay' => [
        'key_id' => env('RAZORPAY_KEY_ID'),
        'key_secret' => env('RAZORPAY_KEY_SECRET'),
        'webhook_secret' => env('RAZORPAY_WEBHOOK_SECRET'),
        // Prefer razorpay when keys exist; cashfree remains as fallback.
        'allow_demo' => (bool) env('RAZORPAY_ALLOW_DEMO', env('CASHFREE_ALLOW_DEMO', false)),
    ],

    'razorpayx' => [
        // Payouts stay disabled until the merchant explicitly enables RazorpayX
        // and supplies the payout account/customer identifier from the dashboard.
        'enabled' => (bool) env('RAZORPAYX_ENABLED', false),
        'account_number' => env('RAZORPAYX_ACCOUNT_NUMBER'),
        'key_id' => env('RAZORPAYX_KEY_ID', env('RAZORPAY_KEY_ID')),
        'key_secret' => env('RAZORPAYX_KEY_SECRET', env('RAZORPAY_KEY_SECRET')),
        'webhook_secret' => env('RAZORPAYX_WEBHOOK_SECRET', env('RAZORPAY_WEBHOOK_SECRET')),
        'mode' => env('RAZORPAYX_PAYOUT_MODE', 'NEFT'),
    ],

];
