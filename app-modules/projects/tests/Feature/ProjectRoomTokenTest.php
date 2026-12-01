<?php

namespace Modules\Projects\Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectCollaborator;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class ProjectRoomTokenTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const SECRET = 'test-only-collaboration-secret-at-least-32-bytes';

    protected function setUp(): void
    {
        parent::setUp();

        config(['collaboration.secret' => self::SECRET, 'collaboration.url' => 'ws://localhost:1234']);
    }

    #[TestWith([true])]
    #[TestWith([false])]
    public function test_project_members_receive_a_short_lived_credential_for_one_document(bool $isOwner): void
    {
        $this->freezeTime();
        $project = Project::factory()->create();
        $member = $isOwner ? $project->owner : User::factory()->create();
        if (! $isOwner) {
            ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);
        }

        $document = 'project:'.$project->id;
        $response = $this->actingAs($member)->postJson(route('projects.room-token', $project))
            ->assertOk()
            ->assertJsonPath('document', $document)
            ->assertJsonPath('url', 'ws://localhost:1234')
            ->assertHeaderContains('Cache-Control', 'no-store');

        [$payload, $signature] = explode('.', $response->json('token'));
        $this->assertSame([
            'sub' => (string) $member->id,
            'doc' => $document,
            'exp' => now()->addMinutes(2)->getTimestamp(),
        ], json_decode(base64_decode(strtr($payload, '-_', '+/'), true), true, flags: JSON_THROW_ON_ERROR));
        $this->assertSame(hash_hmac('sha256', $payload, self::SECRET, true), base64_decode(strtr($signature, '-_', '+/'), true));
    }

    public function test_room_access_is_checked_again_each_time_a_credential_is_requested(): void
    {
        $project = Project::factory()->create();
        $member = User::factory()->create();
        $otherProject = Project::factory()->create();
        ProjectCollaborator::factory()->for($otherProject)->create(['email' => $member->email]);
        $url = route('projects.room-token', $project);

        $this->postJson($url)->assertUnauthorized();
        $this->actingAs($member)->postJson($url)->assertForbidden();
        $this->postJson(route('projects.room-token', $otherProject->id + 1000))->assertNotFound();

        $membership = ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);
        $this->postJson($url)->assertOk();
        $membership->delete();
        $this->postJson($url)->assertForbidden();
    }

    public function test_room_credential_issuance_requires_service_configuration(): void
    {
        config(['collaboration.secret' => null]);
        $project = Project::factory()->create();

        $this->actingAs($project->owner)->postJson(route('projects.room-token', $project))->assertServiceUnavailable();
    }
}
