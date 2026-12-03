<?php

namespace Modules\Projects\Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Modules\Projects\Models\DesignRun;
use Modules\Projects\Models\Project;
use Modules\Projects\Models\ProjectChatMessage;
use Modules\Projects\Models\ProjectCollaborator;
use Tests\TestCase;

class ProjectAiChatTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_chat_is_project_scoped_and_requires_a_verified_collaborator_or_owner(): void
    {
        $project = Project::factory()->create();
        $other = Project::factory()->create();
        $member = User::factory()->unverified()->create();
        ProjectCollaborator::factory()->for($project)->create(['email' => $member->email]);
        ProjectChatMessage::factory()->for($other)->create(['content' => 'another project']);
        $run = DesignRun::factory()->for($project)->completed()->create();
        $message = ProjectChatMessage::factory()->for($project)->create([
            'design_run_id' => $run->id, 'content' => '<strong>Saved canvas.</strong>',
        ]);
        $url = route('projects.ai-chat.index', $project);

        $this->getJson($url)->assertUnauthorized();
        $this->actingAs($other->owner)->getJson($url)->assertForbidden();
        $this->actingAs($member)->getJson($url)->assertForbidden();
        $member->markEmailAsVerified();

        $this->actingAs($member)->getJson($url)
            ->assertOk()->assertHeaderContains('Cache-Control', 'no-store')
            ->assertJsonCount(1, 'messages')
            ->assertJsonPath('messages.0.authorName', 'AI Architect')
            ->assertJsonPath('messages.0.role', 'assistant')
            ->assertJsonPath('messages.0.content', '<strong>Saved canvas.</strong>')
            ->assertJsonPath('messages.0.id', (string) $message->id)
            ->assertJsonPath('messages.0.runId', (string) $run->id)
            ->assertJsonPath('messages.0.createdAt', $message->created_at->toISOString());
        $this->actingAs($project->owner)->getJson($url)->assertOk()->assertJsonCount(1, 'messages');
    }

    public function test_chat_pages_are_stable_in_both_directions_and_reads_have_no_side_effects(): void
    {
        Queue::fake();
        $this->freezeTime();
        $project = Project::factory()->create();
        $messages = ProjectChatMessage::factory()->for($project)->count(65)->create();
        $url = route('projects.ai-chat.index', $project);

        $feeder = $this->actingAs($project->owner);
        $latest = $feeder->getJson($url)
            ->assertOk()->assertJsonCount(30, 'messages')
            ->assertJsonPath('messages.0.id', (string) $messages[35]->id)
            ->assertJsonPath('messages.29.id', (string) $messages[64]->id)
            ->assertJsonPath('latestCursor', (string) $messages[64]->id);
        $previous = $feeder->getJson($url.'?before='.$latest->json('previousCursor'))
            ->assertJsonCount(30, 'messages')
            ->assertJsonPath('messages.0.id', (string) $messages[5]->id)
            ->assertJsonPath('messages.29.id', (string) $messages[34]->id);
        $feeder->getJson($url.'?before='.$previous->json('previousCursor'))
            ->assertJsonCount(5, 'messages')->assertJsonPath('previousCursor', null);
        $next = $feeder->getJson($url.'?after='.$messages[0]->id)
            ->assertJsonCount(30, 'messages')
            ->assertJsonPath('messages.0.id', (string) $messages[1]->id)
            ->assertJsonPath('hasMoreNewer', true);
        $feeder->getJson($url.'?after='.$next->json('latestCursor'))
            ->assertJsonPath('messages.0.id', (string) $messages[31]->id);
        $feeder->getJson($url.'?after='.$latest->json('latestCursor'))->assertJsonCount(0, 'messages');
        $feeder->getJson($url.'?before=1&after=2')->assertJsonValidationErrors('before');
        $feeder->getJson($url.'?after=invalid')->assertJsonValidationErrors('after');
        Queue::assertNothingPushed();
        $this->assertDatabaseCount('design_runs', 0);
    }
}
