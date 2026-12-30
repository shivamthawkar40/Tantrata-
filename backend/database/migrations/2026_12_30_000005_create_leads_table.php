<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('leads')) {
            return;
        }

        Schema::create('leads', function (Blueprint $table) {
            $table->id();
            $table->string('name', 140);
            $table->string('company_name', 160)->nullable();
            $table->string('phone', 30);
            $table->string('email', 160)->nullable();
            $table->string('service_interest', 160)->nullable();
            $table->string('source', 60)->default('Website');
            $table->string('status', 40)->default('New');
            $table->decimal('estimated_value', 12, 2)->nullable();
            $table->date('follow_up_date')->nullable();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->text('notes')->nullable();
            $table->foreignId('converted_client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->timestamps();

            $table->index('status');
            $table->index('source');
            $table->index('assigned_to');
            $table->index('follow_up_date');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('leads');
    }
};
