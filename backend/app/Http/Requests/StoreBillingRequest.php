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
            'payment_date' => 'nullable|date',
            'renewal_date' => 'nullable|date',
            'status' => 'nullable|in:pending,paid,overdue',
            'notes' => 'nullable|string',
        ];
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('amount') && is_string($this->amount)) {
            $cleaned = preg_replace('/[^\d.\-]/', '', str_replace([',', '₹', 'INR', ' '], '', $this->amount));
            if ($cleaned !== '' && is_numeric($cleaned)) {
                $this->merge(['amount' => (float) $cleaned]);
            }
        }
    }

    public function messages(): array
    {
        return [
            'amount.required' => 'Payment amount is required.',
            'amount.numeric' => 'Payment amount must be a valid number.',
            'amount.gt' => 'Payment amount must be greater than ₹0.00.',
            'payment_date.date' => 'Please enter a valid payment date.',
            'billing_date.date' => 'Please enter a valid billing start date.',
        ];
    }
}
