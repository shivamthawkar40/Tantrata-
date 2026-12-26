<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class AdminSeeder extends Seeder
{
    public function run(): void
    {
        User::updateOrCreate(
            ['email' => 'admin@tantrata.com'],
            [
                'name' => 'Tantrata Admin',
                'phone' => '+919876543210',
                'password' => Hash::make('password123'),
                'role' => 'admin',
                'is_active' => true,
                'email_notifications_enabled' => true,
            ]
        );
    }
}
