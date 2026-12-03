<?php

namespace Modules\Projects\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

class ProjectRoomDesignClient
{
    /** @return array{nodes: list<array<string, mixed>>, edges: list<array<string, mixed>>} */
    public function graph(int $projectId): array
    {
        return $this->readGraph($this->request($projectId)->get('graph')->throw()->json());
    }

    /** @return array{nodes: list<array<string, mixed>>, edges: list<array<string, mixed>>}|null */
    public function savedGraph(int $projectId): ?array
    {
        $response = $this->request($projectId)->get('graph', ['saved' => '1']);
        if ($response->conflict()) {
            return null;
        }

        $graph = $response->throw()->json();
        if (! is_int($graph['revision'] ?? null) || $graph['revision'] < 0) {
            throw new RuntimeException('Invalid saved revision from the collaboration service.');
        }

        return $this->readGraph($graph);
    }

    /** @return array{nodes: list<array<string, mixed>>, edges: list<array<string, mixed>>} */
    private function readGraph(mixed $graph): array
    {
        if (! is_array($graph) || ! is_array($graph['nodes'] ?? null) || ! is_array($graph['edges'] ?? null)) {
            throw new RuntimeException('Invalid graph response from the collaboration service.');
        }

        return ['nodes' => $graph['nodes'], 'edges' => $graph['edges']];
    }

    public function status(int $projectId, int $runId): string
    {
        return $this->state($this->request($projectId)->get('runs/'.$runId)->throw()->json('state'));
    }

    /** @param list<array<string, mixed>> $plan */
    public function apply(int $projectId, int $runId, array $plan): string
    {
        $response = $this->request($projectId)->post('runs/'.$runId, ['operations' => $plan]);

        return match ($response->status()) {
            409 => 'conflict',
            422 => 'invalid',
            default => $this->state($response->throw()->json('state')),
        };
    }

    /** @param list<string> $eventTypes */
    public function notify(int $projectId, array $eventTypes): void
    {
        try {
            $this->request($projectId)->timeout(2)->post('events', ['types' => $eventTypes])->throw();
        } catch (Throwable $exception) {
            Log::notice('Could not signal a project AI update.', ['project' => $projectId, 'exception' => $exception::class]);
        }
    }

    private function state(mixed $value): string
    {
        if (! in_array($value, ['missing', 'saving', 'saved'], true)) {
            throw new RuntimeException('Invalid design run state from the collaboration service.');
        }

        return $value;
    }

    private function request(int $projectId): PendingRequest
    {
        $secret = config('collaboration.design_secret');

        if (! is_string($secret) || strlen($secret) < 32) {
            throw new RuntimeException('The collaboration design service is not configured.');
        }

        $endpoint = rtrim(config('collaboration.design_url'), '/').'/internal/projects/'.$projectId.'/design/';

        return Http::baseUrl($endpoint)->withToken($secret)->acceptJson()
            ->withoutRedirecting()->connectTimeout(2)->timeout(18);
    }
}
