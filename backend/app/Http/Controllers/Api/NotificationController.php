<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\NotificationLog;
use App\Models\ReminderSetting;
use App\Services\ReminderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function __construct(
        private readonly ReminderService $reminderService,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $logs = NotificationLog::with(['reminder.related', 'reminder.client', 'client', 'user'])
            ->latest('sent_at')
            ->latest('id')
            ->limit((int) $request->input('limit', 80))
            ->get();

        $unreadCount = NotificationLog::whereNull('read_at')->count();

        return response()->json([
            'unread_count' => $unreadCount,
            'notifications' => $logs,
        ]);
    }

    public function markRead(NotificationLog $notification): JsonResponse
    {
        if (!$notification->read_at) {
            $notification->update(['read_at' => now()]);
        }

        return response()->json($notification);
    }

    public function markAllRead(): JsonResponse
    {
        NotificationLog::whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['message' => 'All notifications marked as read']);
    }

    public function destroy(NotificationLog $notification): JsonResponse
    {
        $notification->delete();

        return response()->json([
            'message' => 'Notification history item deleted.',
            'unread_count' => NotificationLog::whereNull('read_at')->count(),
        ]);
    }

    public function clearAll(): JsonResponse
    {
        $deleted = NotificationLog::query()->delete();

        return response()->json([
            'message' => 'All notification history cleared.',
            'deleted' => $deleted,
            'unread_count' => 0,
        ]);
    }

    public function settings(): JsonResponse
    {
        $this->reminderService->ensureDefaultSettings();

        return response()->json(
            ReminderSetting::where('billing_type', '!=', 'biennial')->get()
        );
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'settings' => 'required|array',
            'settings.*.billing_type' => 'required|string|in:monthly,yearly,custom',
            'settings.*.reminder_days' => 'required|integer|min:0|max:365',
            'settings.*.emails_per_day' => 'sometimes|integer|min:1|max:24',
            'settings.*.stages' => 'nullable|array',
            'settings.*.notification_enabled' => 'required|boolean',
            'settings.*.in_app_enabled' => 'required|boolean',
            'settings.*.email_enabled' => 'required|boolean',
            'settings.*.repeat_enabled' => 'sometimes|boolean',
            'settings.*.stop_on_acknowledge' => 'sometimes|boolean',
        ]);

        ReminderSetting::where('billing_type', 'biennial')->delete();

        foreach ($validated['settings'] as $item) {
            ReminderSetting::updateOrCreate(
                ['billing_type' => $item['billing_type']],
                [
                    'reminder_days' => $item['reminder_days'],
                    'emails_per_day' => max(1, (int) ($item['emails_per_day'] ?? 1)),
                    'stages' => $item['stages'] ?? [$item['reminder_days'], 1, 0],
                    'notification_enabled' => $item['notification_enabled'],
                    'in_app_enabled' => $item['in_app_enabled'],
                    'email_enabled' => $item['email_enabled'],
                    'repeat_enabled' => $item['repeat_enabled'] ?? true,
                    'stop_on_acknowledge' => $item['stop_on_acknowledge'] ?? true,
                ]
            );
        }

        return response()->json(
            ReminderSetting::where('billing_type', '!=', 'biennial')->get()
        );
    }
}
