<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('billings', 'payment_date')) {
            Schema::table('billings', function (Blueprint $table) {
                $table->date('payment_date')->nullable()->after('billing_date');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('billings', 'payment_date')) {
            Schema::table('billings', function (Blueprint $table) {
                $table->dropColumn('payment_date');
            });
        }
    }
};
