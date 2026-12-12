<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Message;
use App\Models\Report;
use App\Models\User;
use App\Support\ChildSafetySession;
use App\Support\ReportedMessageEvidence;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class ChildSafetyController extends Controller
{
    public function index(Request $request)
    {
        $this->actor($request);
        $filter = $request->validate([
            'status' => ['nullable', Rule::in(Report::STATUSES)],
            'perPage' => 'integer|in:10,25,50,100',
            'q' => 'nullable|string|max:80',
            'from' => 'nullable|date_format:Y-m-d',
            'to' => 'nullable|date_format:Y-m-d',
            'sort' => 'nullable|in:newest,oldest',
        ]);
        $queue = Report::query()->whereIn('reason', Report::REVIEW_REASONS);
        if (! empty($filter['from'])) {
            $queue->whereDate('created_at', '>=', $filter['from']);
        }
        if (! empty($filter['to'])) {
            $queue->whereDate('created_at', '<=', $filter['to']);
        }
        if ($term = trim($filter['q'] ?? '')) {
            $queue->where(function ($query) use ($term) {
                $query->where('reason', 'like', '%'.str_replace(' ', '_', $term).'%');
                if (ctype_digit(ltrim($term, '#'))) {
                    $query->orWhere('id', (int) ltrim($term, '#'))->orWhere('reported_user_id', (int) ltrim($term, '#'));
                }
            });
        }
        $urgent = Report::urgentOpenCount();
        $reports = $queue->when($filter['status'] ?? null, fn ($query, $status) => $query->where('status', $status))
            ->orderByRaw("case when priority = 'urgent' and status in ('new', 'investigating') then 0 else 1 end")
            ->orderBy('id', ($filter['sort'] ?? '') === 'oldest' ? 'asc' : 'desc')
            ->paginate((int) ($filter['perPage'] ?? 20), ['id', 'reported_user_id', 'reason', 'priority', 'status', 'created_at']);

        return response()->json(['urgent' => $urgent, 'reports' => $reports])->header('Cache-Control', 'private, no-store');
    }

    public function show(Request $request, int $id)
    {
        $actor = $this->actor($request);
        $report = $this->caseQuery()->findOrFail($id);
        $this->audit($report, $actor, 'viewed');
        $events = DB::table('report_audit_events')->where('report_id', $id)
            ->latest('id')->limit(100)->get()->map(fn ($event) => [
                'actor' => $event->actor,
                'action' => $event->action,
                'at' => $event->created_at,
                'metadata' => json_decode(Crypt::decryptString($event->metadata), true, 512, JSON_THROW_ON_ERROR),
            ]);

        return response()->json([
            'report' => $report->only(['id', 'reported_user_id', 'reason', 'details', 'message_id', 'status', 'priority']),
            'events' => $events,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function update(Request $request, int $id)
    {
        $actor = $this->actor($request);
        $data = $request->validate([
            'action' => ['required', Rule::in(['change_status', 'suspend', 'remove_content', 'record_referral'])],
            'status' => ['required_if:action,change_status', Rule::in(['new', 'investigating', 'resolved', 'dismissed'])],
            'authority' => 'required_if:action,record_referral|string|max:150',
            'reference' => 'required_if:action,record_referral|string|max:150',
        ]);

        DB::transaction(function () use ($id, $actor, $data) {
            $report = $this->caseQuery()->lockForUpdate()->findOrFail($id);
            $previous = $report->status;
            $metadata = [];
            switch ($data['action']) {
                case 'change_status':
                    $report->status = $data['status'];
                    break;
                case 'suspend':
                    User::query()->lockForUpdate()->findOrFail($report->reported_user_id)->suspendByModerator();
                    break;
                case 'remove_content':
                    abort_unless($report->message_id, 422, 'This report has no specific message. Suspend the account to restrict its profile.');
                    $metadata['contentOutcome'] = $this->removeMessage($report);
                    $metadata['messageId'] = $report->message_id;
                    break;
                case 'record_referral':
                    $report->status = 'escalated';
                    $metadata = ['authority' => $data['authority'], 'reference' => $data['reference']];
                    break;
            }
            $report->save();
            $this->audit($report, $actor, $data['action'], $metadata + [
                'previousStatus' => $previous,
                'status' => $report->status,
            ]);
        });

        return response()->json(['message' => 'Case updated.'])->header('Cache-Control', 'private, no-store');
    }

    private function actor(Request $request): string
    {
        $key = (string) config('app.admin_key');
        $email = ChildSafetySession::actor((string) $request->header('X-Child-Safety-Session'));
        abort_unless($key !== '' && ($key !== 'ixoya-local-admin' || app()->isLocal())
            && $email && $request->attributes->get('admin_email') === $email, 401,
            'Sign out and sign in again with your admin password.');

        return $email;
    }

    public function logout(Request $request)
    {
        $this->actor($request);
        ChildSafetySession::revoke((string) $request->header('X-Child-Safety-Session'));

        return response()->noContent();
    }

    private function caseQuery()
    {
        return Report::query()->whereIn('reason', Report::REVIEW_REASONS);
    }

    private function audit(Report $report, string $actor, string $action, array $metadata = []): void
    {
        DB::table('report_audit_events')->insert([
            'report_id' => $report->id,
            'actor' => $actor,
            'action' => $action,
            'metadata' => Crypt::encryptString(json_encode($metadata, JSON_THROW_ON_ERROR)),
            'created_at' => now(),
        ]);
    }

    private function removeMessage(Report $report): string
    {
        $message = Message::query()->where('sender_id', $report->reported_user_id)
            ->lockForUpdate()->find($report->message_id);
        if (! $message) {
            return 'already unavailable';
        }
        if (! empty($message->meta['removedByModeration'])) {
            return 'already removed';
        }

        $path = ReportedMessageEvidence::preserve($message);
        if ($path && Storage::disk('public')->exists($path)) {
            abort_unless(Storage::disk('public')->delete($path), 503);
        }
        $message->update(['type' => 'text', 'body' => 'Message removed by Ixoya.', 'meta' => ['removedByModeration' => true], 'expires_at' => null]);

        return 'removed';
    }
}
