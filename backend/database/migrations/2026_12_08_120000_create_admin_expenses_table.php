<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('admin_expenses', function (Blueprint $table) {
            $table->id();
            $table->uuid('request_id')->unique();
            $table->date('incurred_on')->index();
            $table->string('category', 40);
            $table->string('description', 255);
            $table->decimal('amount_inr', 14, 2);
            $table->boolean('repeats_monthly')->default(false);
            $table->uuid('series_id')->nullable()->index();
            $table->string('receipt_path')->nullable();
            $table->string('receipt_sha256', 64)->nullable();
            $table->string('recorded_by');
            $table->timestamps();
            $table->unique(['series_id', 'incurred_on']);
        });
        Schema::create('admin_member_reviews', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id')->index();
            $table->unsignedBigInteger('verification_id')->nullable();
            $table->string('actor');
            $table->string('decision', 16);
            $table->string('reason', 500)->nullable();
            $table->timestamp('created_at');
        });
        Schema::table('coin_transactions', function (Blueprint $table) {
            $table->index(['reference_type', 'reference_id'], 'coin_transactions_reference_index');
        });
    }
};
