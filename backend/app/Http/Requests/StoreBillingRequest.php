<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreBillingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'client_id' => 'required|exists:clients,id',
            'service_id' => 'required|exists:services,id',
            'project_id' => 'nullable|exists:projects,id',
            'domain_or_project' => 'nullable|string|max:255',
            'amount' => 'required|numeric|gt:0',
            'billing_date' => 'required|date',
            'renewal_date' => 'nullable|date',
            'status' => 'nullable|in:pending,paid,overdue',
            'notes' => 'nullable|string',
        ];
    }

    public function messages(): array
    {
        return [
            'amount.gt' => 'Payment amount must be greater than ₹0.00.',
        ];
    }
}
