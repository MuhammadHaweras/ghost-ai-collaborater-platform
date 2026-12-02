<?php

namespace Modules\Projects\Tests\Feature;

use GuzzleHttp\Promise\Create;
use GuzzleHttp\Promise\PromiseInterface;
use GuzzleHttp\Psr7\Response;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\Storage;
use League\Flysystem\UnableToReadFile;
use League\Flysystem\UnableToWriteFile;
use Mockery;
use Modules\Projects\Models\Project;
use PHPUnit\Framework\Attributes\TestWith;
use Psr\Http\Message\RequestInterface;
use Tests\TestCase;

class ProjectCanvasSnapshotTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const SECRET = 'test-only-snapshot-service-secret-at-least-32-bytes';

    private const SNAPSHOT = ['version' => 1, 'update' => 'AAA='];

    protected function setUp(): void
    {
        parent::setUp();

        config(['collaboration.snapshot_secret' => self::SECRET, 'collaboration.snapshot_disk' => 's3']);
    }

    public function test_browser_sessions_and_incorrect_credentials_get_401_before_project_binding(): void
    {
        $project = Project::factory()->create();
        $show = route('projects.canvas-snapshot.show', $project);
        $update = route('projects.canvas-snapshot.update', $project);

        $this->getJson($show)->assertUnauthorized();
        $this->actingAs($project->owner)->putJson($update, self::SNAPSHOT)->assertUnauthorized();
        $this->withToken('wrong-token')->getJson($show)->assertUnauthorized();
        $this->getJson(route('projects.canvas-snapshot.show', $project->id + 1))->assertUnauthorized();
        $this->assertNull($project->fresh()->canvas_json_path);
    }

    public function test_missing_service_configuration_returns_503(): void
    {
        config(['collaboration.snapshot_secret' => null]);
        $project = Project::factory()->create();

        $this->withToken(self::SECRET)->getJson(route('projects.canvas-snapshot.show', $project))->assertServiceUnavailable();
    }

    public function test_snapshots_are_written_and_read_by_bound_project_with_a_stable_key(): void
    {
        $disk = Storage::fake('s3');
        [$project, $other] = Project::factory()->count(2)->create();
        $path = "canvas/{$project->id}.json";
        $otherPath = "canvas/{$other->id}.json";
        $show = route('projects.canvas-snapshot.show', $project);
        $update = route('projects.canvas-snapshot.update', $project);
        $this->withToken(self::SECRET);

        $this->getJson($show)->assertNoContent();
        $this->putJson($update, self::SNAPSHOT)->assertNoContent();
        $this->getJson($show)->assertOk()->assertExactJson(self::SNAPSHOT)->assertHeaderContains('Cache-Control', 'no-store');
        $this->getJson(route('projects.canvas-snapshot.show', $other))->assertNoContent();
        $this->getJson(route('projects.canvas-snapshot.show', $other->id + 1000))->assertNotFound();
        $this->putJson(route('projects.canvas-snapshot.update', '9223372036854775808'), self::SNAPSHOT)->assertNotFound();

        $this->assertSame('{"version":1,"update":"AAA="}', $disk->get($path));
        $disk->assertMissing($otherPath);
        $this->assertSame($path, $project->fresh()->canvas_json_path);
        $this->assertNull($other->fresh()->canvas_json_path);

        $laterSnapshot = ['version' => 1, 'update' => 'AQIA'];
        $this->putJson($update, $laterSnapshot)->assertNoContent();
        $this->getJson($show)->assertOk()->assertExactJson($laterSnapshot);
        $this->assertSame([$path], $disk->allFiles());
        $this->assertSame($path, $project->fresh()->canvas_json_path);
    }

    #[TestWith([['version' => 2, 'update' => 'AAA=']])]
    #[TestWith([['version' => 1, 'update' => 'invalid!']])]
    #[TestWith([['version' => 1, 'update' => 'AAA=', 'path' => 'canvas/2.json']])]
    public function test_invalid_snapshot_envelopes_get_422_without_writing(array $envelope): void
    {
        $disk = Storage::fake('s3');
        $project = Project::factory()->create();

        $this->withToken(self::SECRET)->putJson(route('projects.canvas-snapshot.update', $project), $envelope)
            ->assertUnprocessable()->assertJsonPath('message', 'Invalid canvas snapshot.');
        $disk->assertDirectoryEmpty('canvas');
        $this->assertNull($project->fresh()->canvas_json_path);
    }

    public function test_missing_or_invalid_objects_for_a_recorded_key_get_503(): void
    {
        $disk = Storage::fake('s3');
        $project = Project::factory()->create();
        $path = "canvas/{$project->id}.json";
        $project->update(['canvas_json_path' => $path]);
        $url = route('projects.canvas-snapshot.show', $project);

        $this->withToken(self::SECRET)->getJson($url)->assertServiceUnavailable();
        $disk->put($path, '{"version":2,"update":"AAA="}');
        $this->getJson($url)->assertServiceUnavailable();
        $this->assertSame($path, $project->fresh()->canvas_json_path);
        $this->assertSame('{"version":2,"update":"AAA="}', $disk->get($path));
    }

    public function test_a_recorded_path_for_a_different_project_cannot_be_read(): void
    {
        $disk = Storage::fake('s3');
        $other = Project::factory()->create();
        $otherPath = "canvas/{$other->id}.json";
        $project = Project::factory()->create(['canvas_json_path' => $otherPath]);
        $disk->put($otherPath, '{"version":1,"update":"AAA="}');

        $this->withToken(self::SECRET)->getJson(route('projects.canvas-snapshot.show', $project))->assertServiceUnavailable();
    }

    public function test_storage_exceptions_get_503_without_acknowledging_metadata(): void
    {
        [$project, $savedProject] = Project::factory()->count(2)->create();
        $projectPath = "canvas/{$project->id}.json";
        $savedPath = "canvas/{$savedProject->id}.json";
        $savedProject->update(['canvas_json_path' => $savedPath]);
        $disk = Mockery::mock(FilesystemAdapter::class);
        $disk->shouldReceive('get')->once()->with($savedPath)->andThrow(UnableToReadFile::fromLocation($savedPath));
        $disk->shouldReceive('put')->once()->with($projectPath, '{"version":1,"update":"AAA="}', Mockery::type('array'))
            ->andThrow(UnableToWriteFile::atLocation($projectPath));
        Storage::shouldReceive('disk')->twice()->with('s3')->andReturn($disk);

        $this->withToken(self::SECRET)->getJson(route('projects.canvas-snapshot.show', $savedProject))->assertServiceUnavailable();
        $this->putJson(route('projects.canvas-snapshot.update', $project), self::SNAPSHOT)->assertServiceUnavailable();
        $this->assertNull($project->fresh()->canvas_json_path);
        $this->assertSame($savedPath, $savedProject->fresh()->canvas_json_path);
    }

    public function test_the_s3_adapter_sends_r2_compatible_snapshot_reads_and_writes(): void
    {
        $project = Project::factory()->create();
        $path = "canvas/{$project->id}.json";
        $requests = [];
        config([
            'filesystems.disks.s3.key' => 'test-key',
            'filesystems.disks.s3.secret' => 'test-secret',
            'filesystems.disks.s3.region' => 'auto',
            'filesystems.disks.s3.bucket' => 'private-bucket',
            'filesystems.disks.s3.endpoint' => 'https://account.r2.cloudflarestorage.com',
            'filesystems.disks.s3.use_path_style_endpoint' => true,
            'filesystems.disks.s3.http_handler' => static function (RequestInterface $request) use (&$requests): PromiseInterface {
                $requests[] = $request;

                return Create::promiseFor($request->getMethod() === 'GET'
                    ? new Response(200, ['Content-Type' => 'application/json'], '{"version":1,"update":"AAA="}')
                    : new Response(200));
            },
        ]);

        $this->withToken(self::SECRET)->putJson(route('projects.canvas-snapshot.update', $project), self::SNAPSHOT)->assertNoContent();
        $this->getJson(route('projects.canvas-snapshot.show', $project))->assertOk()->assertExactJson(self::SNAPSHOT);

        $this->assertCount(2, $requests);
        $this->assertSame('PUT', $requests[0]->getMethod());
        $this->assertSame('/private-bucket/'.$path, $requests[0]->getUri()->getPath());
        $this->assertFalse($requests[0]->hasHeader('x-amz-acl'));
        $this->assertFalse($requests[0]->hasHeader('x-amz-sdk-checksum-algorithm'));
        $this->assertSame('application/json', $requests[0]->getHeaderLine('Content-Type'));
        $this->assertSame('GET', $requests[1]->getMethod());
        $this->assertSame('/private-bucket/'.$path, $requests[1]->getUri()->getPath());
        $this->assertFalse($requests[1]->hasHeader('x-amz-checksum-mode'));
    }
}
