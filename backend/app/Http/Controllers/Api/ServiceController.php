<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectServiceItem;
use App\Models\Service;
use App\Support\TextFormat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ServiceController extends Controller
{
    public function index(): JsonResponse
    {
        $services = Service::latest()->get();
        $this->attachProjectsCounts($services);
        return response()->json($services);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'description' => 'nullable|string',
            'default_price' => 'nullable|numeric|min:0',
            'billing_cycle' => 'nullable|in:one_time,monthly,yearly',
            'is_active' => 'sometimes|boolean',
        ]);
        $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        $validated['default_price'] = $validated['default_price'] ?? 0;
        $validated['billing_cycle'] = $validated['billing_cycle'] ?? 'yearly';

        $service = Service::create($validated);
        $service->setAttribute('projects_count', 0);
        return response()->json($service, 201);
    }

    public function show(Service $service): JsonResponse
    {
        $this->attachProjectsCounts(collect([$service]));
        return response()->json($service);
    }

    public function update(Request $request, Service $service): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'description' => 'nullable|string',
            'default_price' => 'nullable|numeric|min:0',
            'billing_cycle' => 'nullable|in:one_time,monthly,yearly',
            'is_active' => 'sometimes|boolean',
        ]);

        if (isset($validated['name'])) {
            $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        }
        $service->update($validated);
        $this->attachProjectsCounts(collect([$service]));
        return response()->json($service);
    }

    public function destroy(Service $service): JsonResponse
    {
        $service->delete();
        return response()->json(['message' => 'Service deleted']);
    }

    private function attachProjectsCounts($services): void
    {
        $ids = $services->pluck('id')->filter()->values();
        if ($ids->isEmpty()) {
            return;
        }

        $projectSets = [];
        foreach ($ids as $id) {
            $projectSets[(int) $id] = [];
        }

        $primaryRows = Project::whereIn('service_id', $ids)->get(['id', 'service_id']);
        foreach ($primaryRows as $row) {
            if ($row->service_id) {
                $projectSets[(int) $row->service_id][(int) $row->id] = true;
            }
        }

        $itemRows = ProjectServiceItem::whereIn('service_id', $ids)
            ->whereHas('project')
            ->get(['project_id', 'service_id']);
        foreach ($itemRows as $row) {
            if ($row->service_id && $row->project_id) {
                $projectSets[(int) $row->service_id][(int) $row->project_id] = true;
            }
        }

        foreach ($services as $service) {
            $service->setAttribute('projects_count', count($projectSets[(int) $service->id] ?? []));
        }
    }
}
