<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\PasswordOtpMail;
use App\Mail\ReminderNotificationMail;
use App\Models\ActivityLog;
use App\Models\ApiToken;
use App\Models\Client;
use App\Models\NotificationLog;
use App\Models\PasswordOtp;
use App\Models\Reminder;
use App\Models\User;
use App\Support\EmailValidator;
use App\Support\TextFormat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AuthController extends Controller
{
    public function sendForgotOtp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'max:160', EmailValidator::rule(true)],
        ]);

        $email = strtolower(trim($validated['email']));
        $user = User::where('email', $email)->first();

        if (!$user) {
            return response()->json([
                'message' => 'This email address is not registered with Tantrata CRM.',
            ], 422);
        }

        if (isset($user->is_active) && !$user->is_active) {
            return response()->json([
                'message' => 'This account is inactive. Please contact the administrator.',
            ], 403);
        }

        // Invalidate older unused OTPs for this email
        PasswordOtp::where('email', $email)
            ->whereNull('used_at')
            ->update(['used_at' => now()]);

        $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $expiryMinutes = 10;

        $record = PasswordOtp::create([
            'email' => $email,
            'otp_hash' => Hash::make($otp),
            'expires_at' => now()->addMinutes($expiryMinutes),
        ]);

        try {
            Mail::to($user->email)->send(new PasswordOtpMail($user, $otp, $expiryMinutes));
        } catch (\Throwable $e) {
            $record->delete();
            Log::warning('Forgot password OTP email failed', [
                'email' => $email,
                'error' => $e->getMessage(),
            ]);
            return response()->json([
                'message' => 'Could not send OTP email right now. Please verify SMTP mail configuration and try again.',
            ], 500);
        }

        ActivityLog::create([
            'module' => 'auth',
            'action_type' => 'Password OTP Requested',
            'actor' => $this->formatActor($user),
            'description' => "Sent password reset OTP to {$user->email}",
            'meta' => ['user_id' => $user->id, 'user_role' => $user->role],
        ]);

        return response()->json([
            'message' => "OTP sent to {$user->email}. Valid for {$expiryMinutes} minutes.",
            'expires_in_seconds' => $expiryMinutes * 60,
        ]);
    }

    public function verifyForgotOtp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'max:160', EmailValidator::rule(true)],
            'otp' => ['required', 'string', 'regex:/^\d{6}$/'],
        ], [
            'otp.regex' => 'Please enter a valid 6-digit OTP code.',
        ]);

        $email = strtolower(trim($validated['email']));
        $record = PasswordOtp::where('email', $email)
            ->whereNull('used_at')
            ->latest('id')
            ->first();

        if (!$record) {
            return response()->json([
                'verified' => false,
                'message' => 'No active OTP found. Please request a new OTP.',
            ], 422);
        }

        if ($record->expires_at->isPast()) {
            return response()->json([
                'verified' => false,
                'message' => 'OTP has expired. Please request a new one.',
            ], 422);
        }

        if (!Hash::check($validated['otp'], $record->otp_hash)) {
            return response()->json([
                'verified' => false,
                'message' => 'Invalid OTP code. Please check and try again.',
            ], 422);
        }

        $resetToken = Str::random(48);
        $record->update([
            'verified_at' => now(),
            'reset_token_hash' => hash('sha256', $resetToken),
            'expires_at' => now()->addMinutes(10),
        ]);

        return response()->json([
            'verified' => true,
            'reset_token' => $resetToken,
            'message' => 'OTP verified! Please set your new password.',
        ]);
    }

    public function resetForgotPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'max:160', EmailValidator::rule(true)],
            'reset_token' => ['required', 'string', 'min:20'],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
        ]);

        $email = strtolower(trim($validated['email']));
        $user = User::where('email', $email)->first();

        if (!$user) {
            return response()->json([
                'message' => 'Account not found.',
            ], 404);
        }

        $record = PasswordOtp::where('email', $email)
            ->whereNotNull('verified_at')
            ->whereNull('used_at')
            ->latest('id')
            ->first();

        if (!$record || $record->expires_at->isPast() || !$record->reset_token_hash) {
            return response()->json([
                'message' => 'Your reset session has expired. Please verify a new OTP.',
            ], 422);
        }

        $incomingHash = hash('sha256', $validated['reset_token']);
        if (!hash_equals($record->reset_token_hash, $incomingHash)) {
            return response()->json([
                'message' => 'Invalid password reset token. Please request a new OTP.',
            ], 422);
        }

        $user->update([
            'password' => Hash::make($validated['password']),
        ]);

        $record->update(['used_at' => now()]);
        ApiToken::where('user_id', $user->id)->delete();

        ActivityLog::create([
            'module' => 'auth',
            'action_type' => 'Password Reset',
            'actor' => $this->formatActor($user),
            'description' => "Reset password via Email OTP ({$user->email})",
            'meta' => ['user_id' => $user->id, 'user_role' => $user->role],
        ]);

        return response()->json([
            'message' => 'Password reset successfully! You can now sign in with your new password.',
        ]);
    }

    public function clientRegister(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'max:160', EmailValidator::rule(true)],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
        ]);

        $email = strtolower(trim($validated['email']));
        $emailHash = Client::hashEmail($email);
        $client = $emailHash ? Client::where('email_hash', $emailHash)->first() : null;

        if (!$client) {
            return response()->json([
                'message' => 'This email is not registered as a Tantrata client. Please contact admin/support.',
            ], 422);
        }

        $existingUser = User::where('email', $email)
            ->orWhere('client_id', $client->id)
            ->first();
        if ($existingUser) {
            if ($existingUser->isClient()) {
                return response()->json([
                    'message' => 'Account already exists. Please log in with this email.',
                ], 422);
            }
            return response()->json([
                'message' => 'Account already exists. Please log in with this email.',
            ], 422);
        }

        $user = User::create([
            'name' => $client->name ?: 'Client',
            'phone' => $client->phone,
            'email' => $email,
            'password' => Hash::make($validated['password']),
            'role' => 'client',
            'client_id' => $client->id,
            'is_active' => true,
            'email_notifications_enabled' => true,
        ]);

        [$token] = ApiToken::issue($user, 'client_portal');

        ActivityLog::create([
            'module' => 'auth',
            'action_type' => 'Client Portal Registered',
            'actor' => $this->formatActor($user),
            'description' => "Activated Client Portal access for {$client->name} ({$email})",
            'meta' => ['user_id' => $user->id, 'client_id' => $client->id, 'user_role' => 'client'],
        ]);

        return response()->json([
            'token' => $token,
            'user' => $this->formatUser($user),
            'message' => 'Account created! Please log in with your email and password.',
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'max:160', EmailValidator::rule(true)],
            'password' => ['required', 'string'],
            'portal' => ['nullable', 'string', Rule::in(['crm', 'admin', 'staff', 'client'])],
        ]);

        $email = strtolower(trim($validated['email']));
        $portal = $validated['portal'] ?? null;

        if ($portal === 'client') {
            $user = User::where('email', $email)->first();
            if (!$user) {
                $emailHash = Client::hashEmail($email);
                $client = $emailHash ? Client::where('email_hash', $emailHash)->first() : null;
                if (!$client) {
                    return response()->json([
                        'message' => 'This email is not registered as a Tantrata client. Please contact admin/support.',
                    ], 422);
                }
                return response()->json([
                    'message' => 'No password has been set for this client email yet. Please use "New client? Create account" to activate access.',
                    'needs_registration' => true,
                ], 422);
            }
            if (!Hash::check($validated['password'], $user->password)) {
                return response()->json([
                    'message' => 'Invalid email address or password.',
                ], 401);
            }
            if (!$user->isClient()) {
                return response()->json([
                    'message' => 'Please use the Client Portal login page.',
                ], 403);
            }
            if (!$user->client_id) {
                $emailHash = Client::hashEmail($email);
                $client = $emailHash ? Client::where('email_hash', $emailHash)->first() : null;
                if ($client) {
                    $user->forceFill(['client_id' => $client->id])->saveQuietly();
                }
            }
        } else {
            $user = User::where('email', $email)->first();

            if (!$user || !Hash::check($validated['password'], $user->password)) {
                return response()->json([
                    'message' => 'Invalid email address or password.',
                ], 401);
            }

            if ($portal === 'admin' && !$user->isAdmin()) {
                return response()->json([
                    'message' => 'Please use your own portal login page.',
                ], 403);
            }

            if ($portal === 'staff' && strtolower(trim((string) $user->role)) !== 'staff') {
                return response()->json([
                    'message' => 'Please use the Staff Portal login page.',
                ], 403);
            }
        }

        if (isset($user->is_active) && !$user->is_active) {
            return response()->json([
                'message' => 'Your account is inactive. Please contact the administrator.',
            ], 403);
        }

        [$token] = ApiToken::issue($user, $user->isClient() ? 'client_portal' : 'web');

        $loginAction = $user->isAdmin()
            ? 'Admin Login'
            : ($user->isClient() ? 'Client Login' : 'Staff Login');

        ActivityLog::create([
            'module' => 'auth',
            'action_type' => $loginAction,
            'actor' => $this->formatActor($user),
            'description' => "Signed in to " . ($user->isClient() ? 'Client Portal' : 'Tantrata CRM') . " ({$user->email})",
            'meta' => ['user_id' => $user->id, 'client_id' => $user->client_id, 'user_role' => $user->role],
        ]);

        return response()->json([
            'token' => $token,
            'user' => $this->formatUser($user),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json([
            'user' => $this->formatUser($request->user()),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();
        $token = $request->attributes->get('api_token');
        if ($token instanceof ApiToken) {
            $token->delete();
        } elseif ($plain = $request->bearerToken()) {
            ApiToken::where('token_hash', hash('sha256', $plain))->delete();
        }

        if ($user) {
            ActivityLog::create([
                'module' => 'auth',
                'action_type' => $user->isAdmin() ? 'Admin Logout' : 'Staff Logout',
                'actor' => $this->formatActor($user),
                'description' => "Signed out of Tantrata CRM ({$user->email})",
                'meta' => ['user_id' => $user->id, 'user_role' => $user->role],
            ]);
        }

        return response()->json(['message' => 'Logged out successfully.']);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->user();

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'max:150', EmailValidator::rule(true), Rule::unique('users', 'email')->ignore($user->id)],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/^(\+91[\-\s]?)?[6-9]\d{9}$/'],
            'email_notifications_enabled' => ['sometimes', 'boolean'],
        ], [
            'phone.regex' => 'Enter a valid 10-digit Indian mobile number (with optional +91 prefix).',
        ]);

        $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        $validated['email'] = strtolower(trim($validated['email']));
        if (!empty($validated['phone'])) {
            $digits = preg_replace('/\D/', '', $validated['phone']) ?? '';
            if (strlen($digits) === 12 && str_starts_with($digits, '91')) {
                $digits = substr($digits, 2);
            }
            $validated['phone'] = '+91' . $digits;
        }

        $user->update($validated);

        ActivityLog::create([
            'module' => 'auth',
            'action_type' => 'Profile Updated',
            'actor' => $this->formatActor($user),
            'description' => "Updated admin profile & notification preferences ({$user->email}" . ($user->phone ? ", {$user->phone}" : '') . ')',
            'meta' => ['user_id' => $user->id, 'user_role' => $user->role],
        ]);

        return response()->json([
            'message' => 'Profile updated successfully.',
            'user' => $this->formatUser($user->fresh()),
        ]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $user = $request->user();

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:6', 'confirmed'],
        ]);

        if (!Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Current password is incorrect.',
            ], 422);
        }

        $user->update([
            'password' => $validated['new_password'],
        ]);

        ActivityLog::create([
            'module' => 'auth',
            'action_type' => 'Password Changed',
            'actor' => $this->formatActor($user),
            'description' => "Changed account password for {$user->email}",
            'meta' => ['user_id' => $user->id, 'user_role' => $user->role],
        ]);

        return response()->json(['message' => 'Password updated successfully.']);
    }

    private function formatActor(User $user): string
    {
        $role = match ($user->role) {
            'super_admin' => 'Super Admin',
            'admin' => 'Admin',
            'staff' => 'Staff',
            'client' => 'Client',
            default => ucfirst(str_replace('_', ' ', (string) ($user->role ?: 'User'))),
        };
        return "{$user->name} ({$role})";
    }

    public function testNotifications(Request $request): JsonResponse
    {
        $user = $request->user();
        $results = [];
        $warnings = [];
        $todayDisplay = now('Asia/Kolkata')->format('d/m/Y');
        $body = "Tantrata Alert Test ({$todayDisplay}): Web App and Email notifications are active for {$user->name}.";

        // 1. Web App (In-App Notification Log)
        $inApp = NotificationLog::create([
            'reminder_id' => null,
            'client_id' => null,
            'user_id' => $user->id,
            'notification_type' => 'in_app',
            'recipient' => $user->email,
            'notification_stage' => 'test_alert',
            'scheduled_at' => now(),
            'sent_at' => now(),
            'delivery_status' => 'sent',
        ]);
        $results['in_app'] = [
            'status' => 'sent',
            'recipient' => $user->email,
            'id' => $inApp->id,
            'message' => 'Delivered to Web App notification center.',
        ];

        // 2. Email (Real Laravel Mail SMTP dispatch)
        $defaultMailer = config('mail.default', 'log');
        if ($user->email && ($user->email_notifications_enabled ?? true)) {
            $emailLog = NotificationLog::create([
                'reminder_id' => null,
                'client_id' => null,
                'user_id' => $user->id,
                'notification_type' => 'email',
                'recipient' => $user->email,
                'notification_stage' => 'test_alert',
                'scheduled_at' => now(),
                'delivery_status' => 'pending',
            ]);
            try {
                $mockReminder = new Reminder([
                    'title' => 'Notification Test Alert',
                    'description' => $body,
                    'category' => 'System Alert Test',
                    'due_date' => now('Asia/Kolkata')->toDateString(),
                    'reminder_date' => now('Asia/Kolkata')->toDateString(),
                    'priority' => 'medium',
                ]);
                Mail::to($user->email)->send(new ReminderNotificationMail($mockReminder, 'test_alert'));

                if ($defaultMailer === 'log' || $defaultMailer === 'array') {
                    $msg = "Email written to Laravel log (MAIL_MAILER={$defaultMailer}). Configure SMTP credentials in backend/.env to deliver real emails to {$user->email}.";
                    $emailLog->update(['sent_at' => now(), 'delivery_status' => 'logged', 'error_message' => $msg]);
                    $results['email'] = ['status' => 'logged', 'recipient' => $user->email, 'mailer' => $defaultMailer, 'message' => $msg];
                    $warnings[] = $msg;
                } else {
                    $emailLog->update(['sent_at' => now(), 'delivery_status' => 'sent']);
                    $results['email'] = ['status' => 'sent', 'recipient' => $user->email, 'mailer' => $defaultMailer, 'message' => "Email sent to {$user->email} via {$defaultMailer}."];
                }
            } catch (\Throwable $e) {
                $rawErr = $e->getMessage();
                $friendlyErr = str_contains($rawErr, '535') || str_contains($rawErr, 'BadCredentials') || str_contains($rawErr, 'Username and Password not accepted')
                    ? 'Gmail rejected MAIL_PASSWORD. Generate a 16-character Google App Password (with 2-Step Verification ON) and paste it into MAIL_PASSWORD in backend/.env, then restart php artisan serve.'
                    : $rawErr;
                $emailLog->update(['delivery_status' => 'failed', 'error_message' => $friendlyErr]);
                $results['email'] = ['status' => 'failed', 'recipient' => $user->email, 'mailer' => $defaultMailer, 'message' => $friendlyErr];
                $warnings[] = $friendlyErr;
            }

            if (preg_match('/@gmai\.com$/i', $user->email) || preg_match('/@gmial\.com$/i', $user->email)) {
                $warnings[] = "Admin email \"{$user->email}\" looks like a typo. Did you mean @gmail.com?";
            }
        } else {
            $results['email'] = ['status' => 'skipped', 'message' => 'Email notifications are disabled or no email is saved in Admin Profile.'];
        }

        ActivityLog::create([
            'module' => 'notifications',
            'action_type' => 'Test Alert Sent',
            'actor' => $user->name,
            'description' => "Test alert: Web={$results['in_app']['status']}, Email={$results['email']['status']} ({$user->email})",
            'meta' => $results,
        ]);

        return response()->json([
            'message' => empty($warnings)
                ? 'Test alert delivered via Web App and Email!'
                : 'Test alert processed with configuration warnings.',
            'mailer' => $defaultMailer,
            'results' => $results,
            'warnings' => $warnings,
        ]);
    }

    private function formatUser(User $user): array
    {
        $allModules = StaffController::ALL_MODULES;
        $isClient = $user->isClient();
        $modulePermissions = $isClient ? [] : $user->getNormalizedPermissions();
        $permissions = $user->isAdmin()
            ? $allModules
            : ($isClient ? [] : array_values(array_keys($modulePermissions)));

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone,
            'role' => $user->role,
            'client_id' => $user->client_id ? (int) $user->client_id : null,
            'client_name' => $isClient ? ($user->client?->name ?? $user->name) : null,
            'permissions' => $permissions,
            'module_permissions' => $modulePermissions,
            'company_upi_id' => config('services.tantrata.upi_id', 'tantrata@upi'),
            'is_active' => (bool) ($user->is_active ?? true),
            'email_notifications_enabled' => (bool) ($user->email_notifications_enabled ?? true),
        ];
    }
}
