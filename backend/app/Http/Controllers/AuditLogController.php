<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Read-only view of the audit trail. Admin only.
 *
 * There is deliberately no create, update or delete here — entries are written
 * by the Auditable trait and the model refuses to be changed afterwards.
 */
class AuditLogController extends Controller
{
    /** Audit history is long; always paginate it. */
    private const PER_PAGE = 50;

    public function index(Request $request): JsonResponse
    {
        $logs = AuditLog::query()
            ->with('user:id,name,username')
            ->recordType($request->string('type')->toString() ?: null)
            ->event($request->string('event')->toString() ?: null)
            ->byUser($request->filled('user_id') ? $request->integer('user_id') : null)
            ->between(
                $request->string('from')->toString() ?: null,
                $request->string('to')->toString() ?: null,
            )
            ->when(
                $request->filled('search'),
                fn ($query) => $query->where('description', 'like', '%'.$request->string('search').'%')
            )
            ->latest('created_at')
            ->paginate(
                perPage: min($request->integer('per_page', self::PER_PAGE), 200),
            )
            ->withQueryString();

        return response()->json([
            'success' => true,
            'data' => $logs->items(),
            'meta' => [
                'current_page' => $logs->currentPage(),
                'last_page' => $logs->lastPage(),
                'per_page' => $logs->perPage(),
                'total' => $logs->total(),
            ],
        ]);
    }

    /**
     * The filter options the UI offers, built from what is actually in the log
     * rather than from a hardcoded list.
     */
    public function filters(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => [
                'types' => AuditLog::query()
                    ->distinct()
                    ->pluck('auditable_type')
                    ->map(fn (string $type) => class_basename($type))
                    ->sort()
                    ->values(),
                'events' => AuditLog::query()
                    ->distinct()
                    ->orderBy('event')
                    ->pluck('event'),
                'users' => AuditLog::query()
                    ->whereNotNull('user_id')
                    ->distinct()
                    ->orderBy('user_name')
                    ->pluck('user_name', 'user_id'),
            ],
        ]);
    }
}
