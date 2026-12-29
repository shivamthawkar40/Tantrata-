<?php

namespace App\Http\Requests;

use App\Support\TextFormat;
use Illuminate\Foundation\Http\FormRequest;

class UpdateReminderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('title') && is_string($this->input('title'))) {
            $this->merge([
                'title' => TextFormat::capitalizeFirst($this->input('title')),
            ]);
        }
    }

    public function rules(): array
    {
        return [
            'client_id' => 'sometimes|required|exists:clients,id',
            'related_type' => 'nullable|string|in:billings,services,projects,custom,Billing,Service,Project',
            'related_id' => 'nullable|integer',
            'title' => ['sometimes', 'required', 'string', 'max:255'],
            'description' => 'nullable|string',
            'category' => 'sometimes|string|max:100',
            'due_date' => 'sometimes|required|date',
            'reminder_date' => 'sometimes|nullable|date',
            'days_before_due' => 'sometimes|integer|min:0|max:365',
            'emails_per_day' => 'sometimes|integer|min:1|max:24',
            'stop_on_acknowledge' => 'sometimes|boolean',
            'priority' => 'sometimes|in:low,medium,high',
            'notification_type' => 'sometimes|in:in_app,email,both',
            'repeat_frequency' => 'sometimes|nullable|in:one_time,monthly,yearly,custom',
            'status' => 'sometimes|in:active,completed,cancelled',
        ];
    }
}
