<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Existing women who chose masked video move to open video.
        if (Schema::hasColumn('users', 'video_style')) {
            DB::table('users')
                ->where('video_style', 'mask')
                ->update(['video_style' => 'open']);
        }
    }

    public function down(): void
    {
        // Irreversible — previous mask preference is not restored.
    }
};
