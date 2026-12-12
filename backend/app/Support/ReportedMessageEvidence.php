<?php

namespace App\Support;

use App\Models\Message;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;

final class ReportedMessageEvidence
{
    public static function preserve(Message $message): ?string
    {
        $vault = Storage::disk('local');
        $public = Storage::disk('public');
        $prefix = 'moderation-evidence/messages/'.$message->id;
        $path = $message->type === 'image' ? ($message->meta['path'] ?? null) : null;
        if ($path !== null) {
            $sender = (int) $message->sender_id;
            abort_unless(is_string($path) && preg_match('#^chat-media/'.$sender.'/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|gif)$#D', $path), 422);
        }
        $record = json_encode($message->only(['type', 'body', 'meta', 'sender_id', 'conversation_id', 'created_at']), JSON_THROW_ON_ERROR);
        if (! $vault->exists($prefix.'.json.enc')) {
            abort_unless($vault->put($prefix.'.json.enc', Crypt::encryptString($record), 'private'), 503);
        }
        if ($path && $public->exists($path) && ! $vault->exists($prefix.'.media')) {
            $stream = $public->readStream($path);
            abort_unless(is_resource($stream), 503);
            try {
                abort_unless($vault->put($prefix.'.media', $stream, 'private'), 503);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }

        return $path;
    }
}
