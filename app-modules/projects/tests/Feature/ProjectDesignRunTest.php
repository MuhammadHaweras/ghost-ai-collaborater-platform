<?php

namespace Modules\Projects\Tests\Feature;

use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Queue\TimeoutExceededException;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Laravel\Ai\Prompts\AgentPrompt;
use Modules\Projects\Ai\DesignAgent;
use Modules\Projects\Jobs\GenerateProjectDesign;
use Modules\Projects\Models\DesignRun;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectChatMessage;
use Modules\Projects\Models\ProjectCollaborator;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\TestCase;

class ProjectDesignRunTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const DESIGN_URL = 'http://collaboration.test';

    private const ROOM = self::DESIGN_URL.'/internal/projects/';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'collaboration.design_url' => self::DESIGN_URL,
            'collaboration.design_secret' => 'test-design-service-secret-at-least-32-bytes',
        ]);
        Http::preventStrayRequests();
    }

    public function test_acceptance_and_replay_share_one_prompt_and_one_queued_job(): void
    {
        Queue::fake();
        Http::fake(['*/events' => Http::response(status: 204)]);
        $project = Project::factory()->create();
        $requestId = (string) Str::uuid();
        $post = route('projects.design-runs.store', $project);
        $current = route('projects.design-runs.current', $project);

        $this->actingAs($project->owner)->getJson($current)->assertExactJson(['run' => null]);
        $response = $this->postJson($post, ['prompt' => '  Design an API  ', 'requestId' => $requestId, 'requester_id' => 0])
            ->assertAccepted()->assertHeaderContains('Cache-Control', 'no-store')
            ->assertJsonPath('run.status', 'queued')->assertJsonMissingPath('run.prompt');
        $runId = $response->json('run.id');

        $this->postJson($post, ['prompt' => 'Design an API', 'requestId' => $requestId])
            ->assertOk()->assertJsonPath('run.id', $runId);
        $this->postJson($post, ['prompt' => 'Design a different API', 'requestId' => $requestId])->assertConflict();

        $member = User::factory()->create();
        ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);
        $this->actingAs($member)->postJson($post, ['prompt' => 'Competing request', 'requestId' => $requestId])->assertConflict();
        $this->getJson($current)->assertOk()->assertJsonPath('run.id', $runId);

        Queue::assertPushedOn('ai', GenerateProjectDesign::class, fn (GenerateProjectDesign $job): bool => $job->connection === 'redis' && (string) $job->runId === $runId);
        Queue::assertPushedTimes(GenerateProjectDesign::class, 1);
        $this->assertDatabaseCount('design_runs', 1);
        $this->assertDatabaseCount('project_chat_messages', 1);
        $this->assertDatabaseHas('project_chat_messages', [
            'design_run_id' => $runId, 'author_id' => $project->owner_id, 'content' => 'Design an API', 'role' => 'user',
        ]);
        Http::assertSent(fn (Request $request): bool => $request->url() === self::ROOM.$project->id.'/design/events'
            && $request['types'] === ['design-run-changed', 'chat-messages-changed']);
    }

    public function test_run_routes_require_project_access_and_validate_input(): void
    {
        Queue::fake();
        Http::fake(['*/events' => Http::response(status: 204)]);
        $project = Project::factory()->create();
        $other = Project::factory()->create();
        $unverified = User::factory()->unverified()->create();
        ProjectCollaborator::factory()->for($project)->create(['email' => $unverified->email]);
        $post = route('projects.design-runs.store', $project);
        $current = route('projects.design-runs.current', $project);

        $this->postJson($post)->assertUnauthorized();
        $this->getJson($current)->assertUnauthorized();
        $this->actingAs($unverified)->postJson($post)->assertForbidden();
        $this->getJson($current)->assertForbidden();
        $this->actingAs($other->owner)->getJson($current)->assertForbidden();
        $this->actingAs($project->owner)->postJson($post, ['requestId' => 'invalid', 'prompt' => ' '])
            ->assertUnprocessable()->assertJsonValidationErrors(['prompt', 'requestId']);
        Queue::assertNothingPushed();

        $unverified->markEmailAsVerified();
        $this->actingAs($unverified)->postJson($post, ['prompt' => 'Build a database', 'requestId' => Str::uuid()->toString()])
            ->assertAccepted();
        $this->actingAs($other->owner)->getJson(route('projects.design-runs.current', $other))->assertExactJson(['run' => null]);
    }

    public function test_database_rejects_a_second_active_run_in_the_same_project(): void
    {
        $first = DesignRun::factory()->create();
        DesignRun::factory()->completed()->for($first->project)->create();

        $this->expectException(UniqueConstraintViolationException::class);
        DesignRun::factory()->for($first->project)->create(['status' => 'running', 'phase' => 'generating']);
    }

    public function test_dispatch_failure_keeps_the_accepted_prompt_and_releases_the_project(): void
    {
        Http::fake(['*/events' => Http::response(status: 204)]);
        Bus::shouldReceive('dispatch')->once()->andThrow(new RuntimeException('private queue error'));
        $project = Project::factory()->create();
        $post = route('projects.design-runs.store', $project);

        $this->actingAs($project->owner)->postJson($post, ['prompt' => 'First', 'requestId' => Str::uuid()->toString()])
            ->assertAccepted()->assertJsonPath('run.failureCode', 'dispatch_unavailable')->assertDontSee('private queue error');
        $this->assertDatabaseHas('project_chat_messages', ['project_id' => $project->id, 'content' => 'First']);

        Bus::fake();
        $this->postJson($post, ['prompt' => 'Second', 'requestId' => Str::uuid()->toString()])
            ->assertAccepted()->assertJsonPath('run.status', 'queued');
    }

    public function test_a_blank_design_is_validated_once_and_completed_only_after_the_room_saves(): void
    {
        $run = DesignRun::factory()->create(['prompt' => 'Add an API and a cache']);
        DesignAgent::fake([[
            'summary' => 'Added an API and a cache.',
            'operations' => [
                $this->newNode('new:api', 'API', 0),
                $this->newNode('new:cache', 'Cache', 240),
                ['type' => 'add_edge', 'id' => 'new:link', 'source' => 'new:api', 'target' => 'new:cache', 'sourceHandle' => 'right', 'targetHandle' => 'left'],
            ],
        ]]);

        Http::fake([
            '*/events' => Http::response(status: 204),
            '*/graph' => Http::response(['nodes' => [], 'edges' => []]),
            self::ROOM.$run->project_id.'/design/runs/'.$run->id => static fn (Request $request) => Http::response([
                'state' => $request->method() === 'POST' ? 'saving' : 'saved',
            ]),
        ]);

        $job = (new GenerateProjectDesign($run->id))->withFakeQueueInteractions();
        app()->call([$job, 'handle']);
        $job->assertReleased(5);
        $this->assertSame('saving', $run->refresh()->phase);
        $this->assertDatabaseMissing('project_chat_messages', ['design_run_id' => $run->id, 'role' => 'assistant']);
        DesignAgent::assertPrompted(fn (AgentPrompt $prompt): bool => str_contains($prompt->prompt, 'Add an API and a cache'));
        Http::assertSent(fn (Request $request): bool => $request->method() === 'POST'
            && str_ends_with($request->url(), '/runs/'.$run->id)
            && $request['operations'][2]['fields'] === [
                'source' => "ai-{$run->id}-1", 'target' => "ai-{$run->id}-2", 'sourceHandle' => 'right', 'targetHandle' => 'left',
            ]);

        $this->work($run);
        $this->work($run);
        DesignAgent::assertPromptedTimes(1);
        $this->assertSame('completed', $run->refresh()->status);
        $this->assertNull($run->plan);
        $this->assertSame(1, ProjectChatMessage::query()->where('design_run_id', $run->id)->where('role', 'assistant')->count());
        $this->assertDatabaseHas('project_chat_messages', ['design_run_id' => $run->id, 'role' => 'assistant', 'content' => 'Added an API and a cache.']);
    }

    #[TestWith([200, 'completed', null])]
    #[TestWith([409, 'failed', 'canvas_conflict'])]
    public function test_targeted_edit_submits_only_the_matching_baseline_fields(int $httpStatus, string $status, ?string $failureCode): void
    {
        $run = DesignRun::factory()->create();
        DesignAgent::fake([['summary' => 'Renamed the service.', 'operations' => [['type' => 'edit_node', 'id' => 'service-id', 'label' => 'API']]]]);
        Http::fake([
            '*/events' => Http::response(status: 204),
            '*/graph' => Http::response(['nodes' => [[
                'id' => 'service-id', 'x' => 0, 'y' => 0, 'width' => 168, 'height' => 84,
                'label' => 'Service', 'shape' => 'rectangle', 'color' => 'blue',
            ]], 'edges' => []]),
            '*/runs/*' => Http::response(['state' => 'saved'], $httpStatus),
        ]);

        $this->work($run);

        Http::assertSent(fn (Request $request): bool => str_contains($request->url(), '/runs/')
            && $request['operations'] === [[
                'type' => 'edit_node', 'id' => 'service-id', 'before' => ['label' => 'Service'], 'fields' => ['label' => 'API'],
            ]]);
        $this->assertSame($status, $run->refresh()->status);
        $this->assertSame($failureCode, $run->failure_code);
    }

    public function test_worker_rechecks_collaborator_access_before_generation_and_before_applying(): void
    {
        Http::fake(['*/events' => Http::response(status: 204), '*/graph' => Http::response(['nodes' => [], 'edges' => []])]);
        $project = Project::factory()->create();
        $member = User::factory()->create();
        $membership = ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);
        $beforeApply = DesignRun::factory()->for($project)->create(['requester_id' => $member->id]);
        $membership->delete();

        DesignAgent::fake();
        $this->work($beforeApply);
        DesignAgent::assertPromptedTimes(0);
        $this->assertSame('access_revoked', $beforeApply->refresh()->failure_code);

        $membership = ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);
        $duringGeneration = DesignRun::factory()->for($project)->create(['requester_id' => $member->id]);
        DesignAgent::fake(function () use ($membership): array {
            $membership->delete();

            return ['summary' => 'Added the service.', 'operations' => []];
        });

        $this->work($duringGeneration);
        $this->assertSame('access_revoked', $duringGeneration->refresh()->failure_code);
        Http::assertNotSent(fn (Request $request): bool => str_contains($request->url(), '/runs/'));
    }

    public function test_invalid_agent_operations_do_not_reach_the_room_writer(): void
    {
        $run = DesignRun::factory()->create();
        DesignAgent::fake([['summary' => 'Connected the missing services.', 'operations' => [
            ['type' => 'add_edge', 'id' => 'new:link', 'source' => 'missing', 'target' => 'also-missing'],
        ]]]);
        Http::fake(['*/events' => Http::response(status: 204), '*/graph' => Http::response(['nodes' => [], 'edges' => []])]);

        $this->work($run);

        $this->assertSame('invalid_plan', $run->refresh()->failure_code);
        Http::assertNotSent(fn (Request $request): bool => str_contains($request->url(), '/runs/'));
        $this->assertDatabaseMissing('project_chat_messages', ['design_run_id' => $run->id, 'role' => 'assistant']);
    }

    public function test_transient_provider_errors_retry_and_exhausted_jobs_show_a_safe_failure(): void
    {
        $run = DesignRun::factory()->create();
        DesignAgent::fake(fn () => throw new RuntimeException('private provider exception'));
        Http::fake(['*/events' => Http::response(status: 204), '*/graph' => Http::response(['nodes' => [], 'edges' => []])]);

        try {
            $this->work($run);
            $this->fail('A transient provider exception should be retried by the worker.');
        } catch (RuntimeException $exception) {
            $this->assertSame('The design provider request failed.', $exception->getMessage());
            $this->assertSame('generating', $run->refresh()->phase);
            (new GenerateProjectDesign($run->id))->failed($exception);
        }

        $this->actingAs($run->requester)->getJson(route('projects.design-runs.current', $run->project))
            ->assertJsonPath('run.failureCode', 'generation_failed')
            ->assertDontSee('private provider exception');
    }

    #[TestWith(['saving', false, 'save_unconfirmed'])]
    #[TestWith(['reading', true, 'worker_timeout'])]
    public function test_exhausted_worker_clears_the_active_run(string $phase, bool $timeout, string $code): void
    {
        $run = DesignRun::factory()->create(['status' => 'running', 'phase' => $phase]);
        Http::fake(['*/events' => Http::response(status: 204)]);

        (new GenerateProjectDesign($run->id))->failed($timeout ? new TimeoutExceededException('private timeout') : new RuntimeException('private storage error'));

        $this->assertSame($code, $run->refresh()->failure_code);
        $this->assertSame('queued', DesignRun::factory()->for($run->project)->create()->status);
    }

    public function test_a_lost_apply_response_reuses_the_saved_plan_and_does_not_regenerate(): void
    {
        $run = DesignRun::factory()->create();
        DesignAgent::fake([['summary' => 'Added the service.', 'operations' => [$this->newNode('new:service', 'Service', 0)]]]);
        Http::fake([
            '*/events' => Http::response(status: 204),
            '*/graph' => Http::response(['nodes' => [], 'edges' => []]),
            '*/runs/*' => Http::sequence()->pushFailedConnection()->push(['state' => 'saved']),
        ]);

        try {
            $this->work($run);
            $this->fail('The lost apply response should be retried.');
        } catch (ConnectionException) {
            $this->assertSame('applying', $run->refresh()->phase);
            $this->assertSame("ai-{$run->id}-1", $run->plan[0]['id']);
        }

        $this->work($run);

        DesignAgent::assertPromptedTimes(1);
        $this->assertSame('completed', $run->refresh()->status);
        $this->assertDatabaseHas('project_chat_messages', [
            'design_run_id' => $run->id, 'role' => 'assistant', 'content' => 'Added the service.',
        ]);
    }

    private function work(DesignRun $run): void
    {
        app()->call([new GenerateProjectDesign($run->id), 'handle']);
    }

    /** @return array<string, mixed> */
    private function newNode(string $id, string $label, int $x): array
    {
        return [
            'type' => 'add_node', 'id' => $id, 'label' => $label, 'x' => $x, 'y' => 0,
            'width' => 168, 'height' => 84, 'shape' => 'rectangle', 'color' => 'blue',
        ];
    }
}
