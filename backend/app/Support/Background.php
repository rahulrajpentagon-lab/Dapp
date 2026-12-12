<?php

namespace App\Support;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Log;

class Background
{
    /** Run an Artisan command and report its actual result to the caller. */
    public static function artisan(string $command): bool
    {
        try {
            return Artisan::call($command) === 0;
        } catch (\Throwable $e) {
            Log::error('Artisan command failed inline', [
                'command' => $command,
                'error' => $e->getMessage(),
            ]);

            return false;
        }
    }
}
