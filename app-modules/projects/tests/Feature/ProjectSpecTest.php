<?php

namespace Modules\Projects\Tests\Feature;

use App\Models\User;
use GuzzleHttp\Promise\Create;
use GuzzleHttp\Promise\PromiseInterface;
use GuzzleHttp\Psr7\Response;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\Client\RequestException;
use Illuminate\Queue\TimeoutExceededException;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Ai\Exceptions\ProviderOverloadedException;
use Laravel\Ai\Prompts\AgentPrompt;
use League\Flysystem\UnableToCheckExistence;
use League\Flysystem\UnableToWriteFile;
use Modules\Projects\Ai\SpecAgent;
use Modules\Projects\Jobs\GenerateProjectSpec;
use Modules\Projects\Models\DesignRun;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectChatMessage;
use Modules\Projects\Models\ProjectCollaborator;
use Modules\Projects\Models\ProjectSpec;
use Modules\Projects\Models\SpecRun;
use Modules\Projects\Services\ProjectSpecFiles;
use PHPUnit\Framework\Attributes\TestWith;
use Psr\Http\Message\RequestInterface;
use RuntimeException;
use Tests\TestCase;

class ProjectSpecTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const ROOM_URL = 'http://collaboration.test';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'collaboration.design_url' => self::ROOM_URL,
            'collaboration.design_secret' => 'test-design-service-secret-at-least-32-bytes',
            'filesystems.spec_disk' => 'local',
        ]);
        Storage::fake('local');
        Http::preventStrayRequests();
    }

    public function test_members_submit_and_replay_a_spec_job_independently_of_design_chat(): void
    {
        Queue::fake();
        Http::fake(['*/events' => Http::response(status: 204)]);
        $design = DesignRun::factory()->create();
        $project = $design->project;
        $member = User::factory()->create();
        ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);
        $post = route('projects.spec-runs.store', $project);
        $current = route('projects.spec-runs.current', $project);
        $data = ['requestId' => Str::uuid()->toString()];

        $this->actingAs($project->owner)->getJson($current)->assertExactJson(['run' => null]);
        $accepted = $this->postJson($post, [...$data, 'project_id' => 0, 'requester_id' => 0])
            ->assertAccepted()->assertHeaderContains('Cache-Control', 'no-store')
            ->assertJsonPath('run.phase', 'queued')->assertJsonPath('run.specId', null)->json('run.id');

        $this->postJson($post, $data)->assertOk()->assertJsonPath('run.id', $accepted);
        $this->actingAs($member)->postJson($post, $data)->assertConflict();
        $this->getJson($current)->assertOk()->assertJsonPath('run.id', $accepted);
        $this->assertDatabaseHas('spec_runs', ['id' => $accepted, 'requester_id' => $project->owner_id, 'project_id' => $project->id]);
        $this->assertDatabaseCount('project_chat_messages', 0);
        $this->assertSame('queued', $design->refresh()->status);

        Queue::assertPushedOn('ai', GenerateProjectSpec::class, fn (GenerateProjectSpec $job): bool => $job->connection === 'redis' && (string) $job->runId === $accepted);
        Queue::assertPushedTimes(GenerateProjectSpec::class, 1);
        Http::assertSent(fn (Request $request): bool => str_ends_with($request->url(), "/projects/{$project->id}/design/events")
            && $request['types'] === ['spec-run-changed']);
    }

    public function test_spec_run_routes_enforce_session_access_validation_and_csrf(): void
    {
        Queue::fake();
        Http::fake(['*/events' => Http::response(status: 204)]);
        $project = Project::factory()->create();
        $unverified = User::factory()->unverified()->create();
        ProjectCollaborator::factory()->for($project)->create(['email' => $unverified->email]);
        $post = route('projects.spec-runs.store', $project);
        $current = route('projects.spec-runs.current', $project);

        $this->postJson($post)->assertUnauthorized();
        $this->getJson($current)->assertUnauthorized();
        $this->actingAs($unverified)->postJson($post)->assertForbidden();
        $this->getJson($current)->assertForbidden();
        $this->actingAs(User::factory()->create())->getJson($current)->assertForbidden();
        $this->actingAs($project->owner)->postJson($post, ['requestId' => 'invalid'])
            ->assertUnprocessable()->assertJsonValidationErrors('requestId');

        $data = ['requestId' => Str::uuid()->toString()];
        $unverified->markEmailAsVerified();
        $this->actingAs($unverified);
        $this->app->instance('env', 'local');
        try {
            $this->postJson($post, $data)->assertStatus(419);
            Queue::assertNothingPushed();
            $this->withSession(['_token' => 'spec-test-token'])->postJson($post, $data, ['X-CSRF-TOKEN' => 'spec-test-token'])
                ->assertAccepted();
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_the_database_prevents_two_active_spec_runs_for_a_project(): void
    {
        $run = SpecRun::factory()->create();
        SpecRun::factory()->for($run->project)->completed()->create();

        $this->expectException(UniqueConstraintViolationException::class);
        SpecRun::factory()->for($run->project)->create(['status' => 'running', 'phase' => 'saving']);
    }

    public function test_dispatch_failure_releases_the_run_slot(): void
    {
        Bus::shouldReceive('dispatch')->once()->andThrow(new RuntimeException('private queue error'));
        Http::fake(['*/events' => Http::response(status: 204)]);
        $project = Project::factory()->create();
        $post = route('projects.spec-runs.store', $project);

        $this->actingAs($project->owner)->postJson($post, ['requestId' => Str::uuid()->toString()])
            ->assertAccepted()->assertJsonPath('run.failureCode', 'dispatch_unavailable')->assertDontSee('private queue error');

        Bus::fake();
        $this->postJson($post, ['requestId' => Str::uuid()->toString()])->assertAccepted()->assertJsonPath('run.status', 'queued');
    }

    public function test_the_worker_generates_from_the_saved_graph_and_bounded_chat_then_publishes_markdown(): void
    {
        config(['ai.spec_model' => 'gemini-3.5-flash-lite']);
        $run = SpecRun::factory()->create();
        $markdown = "# Order API\n\nCalls the database.";
        ProjectChatMessage::factory()->count(13)->for($run->project)->create(['content' => str_repeat('x', 1400)]);
        ProjectChatMessage::factory()->create(['content' => 'Unrelated project']);
        $graph = $this->graph();
        SpecAgent::fake([$markdown]);
        $this->fakeRoom($graph);

        $this->process($run);
        $this->process($run);

        SpecAgent::assertPromptedTimes(1);
        SpecAgent::assertPrompted(function (AgentPrompt $prompt) use ($run, $graph): bool {
            $input = json_decode($prompt->prompt, true, flags: JSON_THROW_ON_ERROR);

            return $prompt->model === 'gemini-3.5-flash-lite'
                && $input['project'] === $run->project->only(['name', 'description'])
                && $input['graph'] === ['nodes' => $graph['nodes'], 'edges' => $graph['edges']]
                && count($input['chat']) === 12
                && collect($input['chat'])->every(fn (array $message): bool => str_starts_with($message['content'], 'xxx') && strlen($message['content']) < 1400);
        });

        $this->assertSame('completed', $run->refresh()->status);
        $this->assertNotNull($run->finished_at);
        $artifact = $run->project->specs()->sole();
        $this->assertSame($run->artifact_id, $artifact->id);
        $this->assertSame($run->artifactPath(), $artifact->object_key);
        $this->assertSame($markdown, Storage::disk('local')->get($run->artifactPath()));
        $this->assertEmpty(Storage::disk('local')->allFiles('spec-inputs'));
        $this->assertSame(13, $run->project->chatMessages()->count());
        Http::assertSent(fn (Request $request): bool => $request->method() === 'GET'
            && $request->url() === self::ROOM_URL."/internal/projects/{$run->project_id}/design/graph?saved=1");
        Http::assertSent(fn (Request $request): bool => $request->method() === 'POST'
            && $request['types'] === ['spec-run-changed', 'specs-changed']);
        Http::assertNotSent(fn (Request $request): bool => str_contains($request->url(), '/design/runs/'));

        $this->actingAs($run->project->owner)->getJson(route('projects.spec-runs.current', $run->project))
            ->assertOk()->assertJsonPath('run.specId', $artifact->id);
    }

    #[TestWith([200, 'empty_canvas'])]
    #[TestWith([409, 'canvas_unavailable'])]
    #[TestWith([503, 'canvas_unavailable'])]
    public function test_empty_or_unavailable_saved_canvas_prevents_generation(int $status, string $code): void
    {
        $run = SpecRun::factory()->create();
        SpecAgent::fake();
        $this->fakeRoom(['revision' => 0, 'nodes' => [], 'edges' => []], $status);

        $job = (new GenerateProjectSpec($run->id))->withFakeQueueInteractions();
        if ($status === 503) {
            $this->expectException(RequestException::class);
        }

        try {
            app()->call([$job, 'handle']);
        } finally {
            if ($status === 409) {
                $job->assertReleased(delay: 5);
            }
            if ($status !== 200) {
                $job->failed(null);
            }

            SpecAgent::assertNeverPrompted();
            $this->assertSame($code, $run->refresh()->failure_code);
            $this->assertDatabaseCount('project_specs', 0);
        }
    }

    #[TestWith([true])]
    #[TestWith([false])]
    public function test_revoked_access_prevents_generation_or_publication(bool $beforeGeneration): void
    {
        $member = User::factory()->create();
        $run = SpecRun::factory()->create(['requester_id' => $member->id]);
        $membership = ProjectCollaborator::factory()->for($run->project)->create(['email' => $member->email]);
        $this->fakeRoom($this->graph());
        SpecAgent::fake(function () use ($membership): string {
            $membership->delete();

            return '# Private project spec';
        });

        if ($beforeGeneration) {
            $membership->delete();
        }

        $this->process($run);

        SpecAgent::assertPromptedTimes($beforeGeneration ? 0 : 1);
        $this->assertSame('access_revoked', $run->refresh()->failure_code);
        Storage::disk('local')->assertMissing($run->artifactPath());
        $this->assertDatabaseCount('project_specs', 0);
    }

    public function test_provider_overload_retries_and_reports_a_safe_reason_after_exhaustion(): void
    {
        $run = SpecRun::factory()->create();
        $this->fakeRoom($this->graph());
        SpecAgent::fake(fn () => throw new ProviderOverloadedException('Private provider context'));
        $job = new GenerateProjectSpec($run->id);

        try {
            app()->call([$job, 'handle']);
            $this->fail('Provider overload should be retryable.');
        } catch (ProviderOverloadedException $exception) {
            $this->assertSame('generating', $run->refresh()->phase);
            $this->assertNull($exception->getPrevious());
            $job->failed($exception);
        }

        $this->actingAs($run->project->owner)->getJson(route('projects.spec-runs.current', $run->project))
            ->assertOk()
            ->assertJsonPath('run.status', 'failed')
            ->assertJsonPath('run.failureCode', 'provider_overloaded')
            ->assertJsonPath('run.failureReason', 'Gemini is temporarily overloaded. Try again shortly.');
    }

    public function test_blank_provider_output_fails_and_a_worker_timeout_releases_the_slot(): void
    {
        $run = SpecRun::factory()->create();
        SpecAgent::fake([" \n\t "]);
        $this->fakeRoom($this->graph());

        $this->process($run);
        $this->assertSame('generation_failed', $run->refresh()->failure_code);

        $next = SpecRun::factory()->for($run->project)->create(['status' => 'running', 'phase' => 'saving']);
        $job = new GenerateProjectSpec($next->id);
        $job->failed(new TimeoutExceededException);
        $this->assertSame('worker_timeout', $next->refresh()->failure_code);
        $this->assertDatabaseCount('project_specs', 0);
    }

    public function test_a_failed_write_reuses_the_captured_input_and_never_lists_an_unwritten_spec(): void
    {
        $run = SpecRun::factory()->create();
        $disk = Storage::disk('local');
        $diskWithWriteFailure = \Mockery::mock($disk)->makePartial();
        $diskWithWriteFailure->shouldReceive('put')->with($run->artifactPath(), '# Captured', \Mockery::type('array'))->once()->andReturnFalse();
        Storage::set('local', $diskWithWriteFailure);
        $this->fakeRoom($this->graph());
        SpecAgent::fake(['# Captured', '# Captured']);

        try {
            $this->process($run);
            $this->fail('The failed write should be retryable.');
        } catch (UnableToWriteFile $exception) {
            $this->assertSame($run->artifactPath(), $exception->location());
        }
        $this->assertSame('saving', $run->refresh()->phase);
        $this->actingAs($run->project->owner)->getJson(route('projects.specs.index', $run->project))
            ->assertOk()->assertExactJson(['specs' => [], 'nextCursor' => null]);

        Storage::set('local', $disk);
        $this->process($run);
        $this->assertSame('completed', $run->refresh()->status);
        $this->assertCount(1, Http::recorded(fn (Request $request): bool => $request->method() === 'GET'));
        Storage::disk('local')->assertExists($run->artifactPath());
    }

    public function test_a_retry_publishes_the_existing_markdown_when_metadata_commit_failed(): void
    {
        $run = SpecRun::factory()->create();
        SpecAgent::fake(['# Published after a retry']);
        $this->fakeRoom($this->graph());

        $failPublication = true;
        ProjectSpec::created(function () use (&$failPublication): void {
            if ($failPublication) {
                throw new RuntimeException('Publication was interrupted.');
            }
        });

        try {
            $this->process($run);
            $this->fail('Publication should roll back.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Publication was interrupted.', $exception->getMessage());
        }

        $this->assertSame('saving', $run->refresh()->phase);
        Storage::disk('local')->assertExists($run->artifactPath());
        $this->assertDatabaseCount('project_specs', 0);

        $failPublication = false;
        $this->process($run);

        SpecAgent::assertPromptedTimes(1);
        $this->assertSame('completed', $run->refresh()->status);
        $this->assertSame($run->artifact_id, $run->project->specs()->sole()->id);
    }

    public function test_published_specs_are_private_and_preview_and_download_use_the_same_object(): void
    {
        $spec = ProjectSpec::factory()->create();
        $member = User::factory()->unverified()->create();
        ProjectCollaborator::factory()->for($spec->project)->create(['email' => $member->email]);
        $other = Project::factory()->create();
        $parameters = ['project' => $spec->project, 'spec' => $spec];
        $preview = route('projects.specs.show', $parameters);
        $download = route('projects.specs.download', $parameters);
        $list = route('projects.specs.index', $spec->project);
        $markdown = "# Service\n\n<script>alert(1)</script>\n\n[bad](javascript:alert%281%29) [docs](https://example.com)";
        Storage::disk('local')->put($spec->object_key, $markdown);

        foreach ([$list, $preview, $download] as $url) {
            $this->getJson($url)->assertUnauthorized();
        }
        foreach ([$member, $other->owner] as $user) {
            foreach ([$list, $preview, $download] as $url) {
                $this->actingAs($user)->getJson($url)->assertForbidden();
            }
        }

        $member->markEmailAsVerified();
        foreach ([$member, $spec->project->owner] as $user) {
            $this->actingAs($user)->getJson($list)->assertOk()
                ->assertJsonPath('specs.0.id', $spec->id)->assertJsonMissingPath('specs.0.object_key');
            $this->getJson($preview)->assertOk()->assertExactJson(['markdown' => $markdown]);
            $response = $this->getJson($preview.'?render=1')->assertOk()->assertJsonPath('markdown', $markdown)
                ->assertHeaderContains('Cache-Control', 'no-store');
            $html = $response->json('html');
            $this->assertStringContainsString('<h1>Service</h1>', $html);
            $this->assertStringContainsString('href="https://example.com"', $html);
            $this->assertStringNotContainsString('<script>', $html);
            $this->assertStringNotContainsString('javascript:', $html);
            $this->get($download)->assertOk()->assertDownload($spec->filename)
                ->assertHeader('Content-Type', 'text/markdown; charset=UTF-8')
                ->assertHeaderContains('Cache-Control', 'no-store')->assertStreamedContent($markdown);
        }

        $this->actingAs($other->owner)->getJson(route('projects.specs.show', ['project' => $other, 'spec' => $spec]))->assertNotFound();
        $this->getJson(route('projects.specs.download', ['project' => $other, 'spec' => $spec]))->assertNotFound();
    }

    public function test_spec_listing_paginates_stably_when_publication_times_match(): void
    {
        $project = Project::factory()->create();
        $runs = SpecRun::factory()->count(21)->for($project)->completed()->create();
        $specs = $runs->map(fn (SpecRun $run): ProjectSpec => ProjectSpec::factory()->for($run)->create(['created_at' => '2026-01-01 00:00:00']));
        $ordered = $specs->pluck('id')->sortDesc()->values();
        $list = route('projects.specs.index', $project);

        $first = $this->actingAs($project->owner)->getJson($list)->assertOk()->assertJsonCount(20, 'specs');
        $this->assertSame($ordered->take(20)->all(), array_column($first->json('specs'), 'id'));
        $cursor = $first->json('nextCursor');
        $this->getJson($list.'?cursor='.$cursor)->assertOk()->assertJsonCount(1, 'specs')
            ->assertJsonPath('specs.0.id', $ordered->last())->assertJsonPath('nextCursor', null);
        $this->getJson($list.'?cursor=invalid')->assertUnprocessable();
    }

    public function test_missing_objects_and_storage_outages_keep_published_metadata(): void
    {
        $spec = ProjectSpec::factory()->create();
        $parameters = ['project' => $spec->project, 'spec' => $spec];
        $this->actingAs($spec->project->owner);
        $routes = ['projects.specs.show', 'projects.specs.download'];
        foreach ($routes as $route) {
            $this->getJson(route($route, $parameters))->assertNotFound()->assertJsonPath('message', 'The spec file is missing.');
        }

        $disk = \Mockery::mock(Storage::disk('local'))->makePartial();
        $disk->shouldReceive('fileExists')->with($spec->object_key)->twice()->andThrow(UnableToCheckExistence::forLocation('private path'));
        Storage::set('local', $disk);
        foreach ($routes as $route) {
            $this->getJson(route($route, $parameters))->assertServiceUnavailable()->assertDontSee('private path');
        }

        $this->assertModelExists($spec);
    }

    public function test_spec_storage_uses_the_private_r2_object_without_an_acl(): void
    {
        $spec = ProjectSpec::factory()->create();
        $markdown = '# Saved architecture';
        $requests = [];
        config([
            'filesystems.spec_disk' => 's3',
            'filesystems.disks.s3.key' => 'test-key',
            'filesystems.disks.s3.secret' => 'test-secret',
            'filesystems.disks.s3.region' => 'auto',
            'filesystems.disks.s3.bucket' => 'private-bucket',
            'filesystems.disks.s3.endpoint' => 'https://account.r2.cloudflarestorage.com',
            'filesystems.disks.s3.use_path_style_endpoint' => true,
            'filesystems.disks.s3.http_handler' => static function (RequestInterface $request) use (&$requests, $markdown): PromiseInterface {
                $requests[] = $request;

                return Create::promiseFor($request->getMethod() === 'GET'
                    ? new Response(200, ['Content-Type' => 'text/markdown'], $markdown)
                    : new Response(200));
            },
        ]);

        app(ProjectSpecFiles::class)->writeMarkdown($spec->specRun, $markdown);
        $this->actingAs($spec->project->owner)->getJson(route('projects.specs.show', ['project' => $spec->project, 'spec' => $spec]))
            ->assertOk()->assertExactJson(['markdown' => $markdown]);

        $this->assertSame(['PUT', 'HEAD', 'GET'], array_map(fn (RequestInterface $request): string => $request->getMethod(), $requests));
        foreach ($requests as $request) {
            $this->assertSame('/private-bucket/'.$spec->object_key, $request->getUri()->getPath());
        }
        $this->assertFalse($requests[0]->hasHeader('x-amz-acl'));
        $this->assertSame('text/markdown; charset=UTF-8', $requests[0]->getHeaderLine('Content-Type'));
    }

    /** @return array<string, mixed> */
    private function graph(): array
    {
        return [
            'revision' => 3,
            'nodes' => [
                ['id' => 'api', 'label' => 'API'],
                ['id' => 'database', 'label' => 'Database'],
            ],
            'edges' => [['id' => 'query', 'source' => 'api', 'target' => 'database']],
        ];
    }

    /** @param array<string, mixed> $graph */
    private function fakeRoom(array $graph, int $status = 200): void
    {
        Http::fake([
            '*/design/graph?saved=1' => Http::response($graph, $status),
            '*/events' => Http::response(status: 204),
        ]);
    }

    private function process(SpecRun $run): void
    {
        app()->call([new GenerateProjectSpec($run->id), 'handle']);
    }
}
