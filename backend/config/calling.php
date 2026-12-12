<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Calling provider
    |--------------------------------------------------------------------------
    |
    | agora  — Agora RTC (recommended for production / cross-network)
    | webrtc — browser peer-to-peer with STUN/TURN fallback
    |
    | If agora is selected but App ID / certificate are missing or still
    | placeholders, the app falls back to webrtc automatically.
    |
    */

    'provider' => env('CALL_PROVIDER', 'webrtc'),

    'enabled' => filter_var(env('CALL_ENABLED', true), FILTER_VALIDATE_BOOLEAN),
    'audio_enabled' => filter_var(env('AUDIO_CALL_ENABLED', true), FILTER_VALIDATE_BOOLEAN),
    'video_enabled' => filter_var(env('VIDEO_CALL_ENABLED', true), FILTER_VALIDATE_BOOLEAN),

    'agora' => [
        'project_id' => env('AGORA_PROJECT_ID', ''),
        // Set only when this project's RTC usage draws from a dedicated allowance.
        'project_allowance_minutes' => env('AGORA_PROJECT_ALLOWANCE_MINUTES'),
        'app_id' => env('AGORA_APP_ID', ''),
        'app_certificate' => env('AGORA_APP_CERTIFICATE', ''),
        'customer_id' => env('AGORA_CUSTOMER_ID', ''),
        'customer_secret' => env('AGORA_CUSTOMER_SECRET', ''),
        'token_expiry' => (int) env('AGORA_TOKEN_EXPIRY', 3600),
    ],

];
